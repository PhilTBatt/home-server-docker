// @ts-check
import { raceMenu } from "./drive-race.js";
import { clamp, limits, tidy, wheelNames } from "./drive-shared.js";
import { pinNames, pinsFor } from "./nunchuk-guide.js";

/** @typedef {import("./drive-shared.js").Look} Look */
/** @typedef {import("./drive-shared.js").Setup} Setup */
/** @typedef {{ key: string, words: string, on?: boolean, more?: boolean, off?: boolean, hold?: boolean }} Row */
/** @typedef {{ label: string, rows: Row[] }} Group */
/** @typedef {import("./drive-check.js").Findings} Findings */
/** @typedef {{ title: string, groups: Group[], told?: Findings }} Menu */
/** @typedef {{ go: boolean, drive: number }} Pushed */

export const trimStep = 5;
export const testShare = 25;
export const testMostMs = 5000;
export const clearMm = 400;
export const pushedPast = 0.5;
export const againAfterMs = 500;
export const againEveryMs = 220;
export const pushMostMs = 3000;
export const shortLabel = 20;

/** @param {string} words @returns {string} */
const capital = (words) => words.charAt(0).toUpperCase() + words.slice(1);

/** @param {number} value @returns {string} */
export function trimWords(value) {
  return value > 0 ? `+${value}` : String(value);
}

/** @param {string} place @returns {number | null} */
export function wheelOf(place) {
  const found = /^wheel:([0-2])$/.exec(place);
  return found === null ? null : Number(found[1]);
}

/**
 * @param {Look} look
 * @param {string} place
 * @param {boolean | null} [tilt]
 * @param {import("./drive-race.js").Race | null} [race]
 * @param {import("./nunchuk-guide.js").HandNow | null} [nunchuk]
 * @param {Findings} [told]
 * @returns {Menu}
 */
export function menuOf(look, place, tilt = null, race = null, nunchuk = null, told = { head: "", parts: [] }) {
  if (place === "race") return raceMenu(race, look.want === "pretend");
  if (place === "wires") {
    return {
      title: "Check the wires",
      groups: [
        { label: "", rows: [{ key: "main", words: "Back" }] },
        { label: "Lift the wheels off the ground first. Keep holding: it turns each wheel for about half a second. Let go to stop", rows: [{ key: "check", words: "Hold to check", hold: true }] },
      ],
      told,
    };
  }
  if (place === "nunchuk" && nunchuk !== null) {
    return {
      title: "Nunchuk",
      groups: [
        { label: "", rows: [{ key: "main", words: "Back" }] },
        { label: "How it steers", rows: [{ key: "steer:tilt", words: "Tilt it", on: nunchuk.steer === "tilt" }, { key: "steer:stick", words: "Use its stick", on: nunchuk.steer === "stick" }] },
        { label: "What it works. Following the screen, that's the robot while you drive", rows: pinsFor(nunchuk).map((pin) => ({ key: `pin:${pin}`, words: pinNames[pin], on: nunchuk.pin === pin })) },
      ],
    };
  }
  const { setup } = look;
  const names = wheelNames[setup.wheels];
  const wheel = wheelOf(place);
  if (wheel !== null && names[wheel] !== undefined) {
    return {
      title: `${capital(names[wheel])} wheel`,
      groups: [
        { label: "", rows: [{ key: "wheels", words: "Back" }] },
        { label: "Which wheel is it, and does it go forwards?", rows: [{ key: `spin:${wheel}`, words: "Hold to spin it", hold: true }, { key: `flip:${wheel}`, words: setup.flip[wheel] ? "Turned round" : "Turn it round", on: setup.flip[wheel] }] },
        { label: `If it creeps when it should be still, nudge it till it stops. Now ${trimWords(setup.trim[wheel])}`, rows: [{ key: `less:${wheel}`, words: "Nudge down", off: setup.trim[wheel] <= -limits.trimMost }, { key: `more:${wheel}`, words: "Nudge up", off: setup.trim[wheel] >= limits.trimMost }] },
      ],
    };
  }
  if (place !== "main" && place !== "nunchuk") {
    return {
      title: "Wheels",
      groups: [
        { label: "", rows: [{ key: "main", words: "Back" }] },
        { label: "How many has it got?", rows: [{ key: "two", words: "Two wheels", on: setup.wheels === "two" }, { key: "three", words: "Three wheels", on: setup.wheels === "three" }] },
        { label: "Set one up", rows: names.map((name, index) => ({ key: `wheel:${index}`, words: `${capital(name)} wheel`, more: true })) },
      ],
    };
  }
  return {
    title: "Menu",
    groups: [
      { label: "", rows: [{ key: "drive", words: "Back to driving" }] },
      ...(look.cameras.length === 0 ? [] : [{ label: "View", rows: look.cameras.map((eye) => ({ key: `view:${eye.id}`, words: eye.name, on: eye.id === look.view })) }]),
      { label: `Top speed, now ${setup.top}%`, rows: [{ key: "slower", words: "Slower", off: setup.top <= limits.topLeast }, { key: "faster", words: "Faster", off: setup.top >= limits.topMost }] },
      { label: "Robot", rows: [{ key: "wheels", words: setup.wheels === "two" ? "Two wheels" : "Three wheels", more: true }, look.want === "pretend" ? { key: "real", words: "Drive the real robot" } : { key: "pretend", words: "Drive the pretend robot" }, { key: "wander", words: "Let it drive itself" }, { key: "race", words: "Race yourself", more: true, ...(race?.racing === true ? { on: true } : {}) }, { key: "wiring", words: "Show the wiring", on: /** @type {Look & { wiring?: boolean }} */ (look).wiring === true }, { key: "wires", words: "Check the wires", more: true }] },
      ...(nunchuk === null ? [] : [{ label: "Nunchuk", rows: [{ key: "nunchuk", words: nunchuk.steer === "tilt" ? "Steers by tilting" : "Steers by its stick", more: true }] }]),
      { label: "This device", rows: [...(tilt === null ? [] : [{ key: "tilt", words: "Steer by tilting it", on: tilt }]), { key: "camera", words: "Use it as a camera" }, { key: "try", words: "Try a controller" }] },
      { label: "", rows: [{ key: "leave", words: "Leave drive mode" }] },
    ],
  };
}

/** @param {number[]} list @param {number} at @param {number} value @returns {number[]} */
const put = (list, at, value) => list.map((one, index) => (index === at ? value : one));

/**
 * @param {Setup} setup
 * @param {string} key
 * @returns {Setup | null}
 */
export function setupAfter(setup, key) {
  const [what, which] = key.split(":");
  const wheel = Number(which);
  /** @type {Setup} */
  let next = setup;
  if (what === "slower") next = { ...setup, top: clamp(setup.top - limits.topStep, limits.topLeast, limits.topMost) };
  if (what === "faster") next = { ...setup, top: clamp(setup.top + limits.topStep, limits.topLeast, limits.topMost) };
  if (what === "two" || what === "three") next = { ...setup, wheels: what };
  if (what === "less") next = { ...setup, trim: put(setup.trim, wheel, clamp(setup.trim[wheel] - trimStep, -limits.trimMost, limits.trimMost)) };
  if (what === "more") next = { ...setup, trim: put(setup.trim, wheel, clamp(setup.trim[wheel] + trimStep, -limits.trimMost, limits.trimMost)) };
  if (what === "flip") next = { ...setup, flip: setup.flip.map((one, index) => (index === wheel ? !one : one)) };
  return JSON.stringify(next) === JSON.stringify(setup) ? null : next;
}

/**
 * @param {import("./drive-shared.js").Wheels} wheels
 * @param {number} wheel
 * @param {number} top
 * @returns {{ drive: number, slide: number, spin: number }}
 */
export function spinOf(wheels, wheel, top) {
  const share = Math.min(1, testShare / top);
  if (wheels === "two") return { drive: tidy(share / 2), slide: 0, spin: tidy(wheel === 0 ? share / 2 : -share / 2) };
  const angle = ([-60, 60, 180][wheel] * Math.PI) / 180;
  return { drive: tidy((-2 / 3) * share * Math.sin(angle)), slide: tidy((2 / 3) * share * Math.cos(angle)), spin: tidy(share / 3) };
}

export function createPusher() {
  let way = 0;
  let fromAt = 0;
  let nextAt = Infinity;
  let held = true;
  return {
    reset() {
      way = 0;
      nextAt = Infinity;
      held = true;
    },
    /** @param {Pushed | null} pushed @param {number} now @returns {{ move: -1 | 0 | 1, pick: boolean }} */
    read(pushed, now) {
      if (pushed === null) {
        way = 0;
        return { move: 0, pick: false };
      }
      const pick = pushed.go && !held;
      held = pushed.go;
      const to = pushed.drive > pushedPast ? -1 : pushed.drive < -pushedPast ? 1 : 0;
      const fresh = to !== way;
      way = to;
      if (to === 0) return { move: 0, pick };
      if (fresh) {
        fromAt = now;
        nextAt = now + againAfterMs;
      } else if (now >= nextAt && now - fromAt < pushMostMs) nextAt = now + againEveryMs;
      else return { move: 0, pick };
      return { move: to, pick };
    },
  };
}

/**
 * @param {{ box: HTMLElement, pick: (key: string) => void, hold: (key: string) => void }} parts
 */
export function createMenu({ box, pick, hold }) {
  let shown = "";
  let at = "";
  /** @type {HTMLButtonElement[]} */
  let buttons = [];
  const told = document.createElement("div");
  told.className = "drv-told";
  told.setAttribute("role", "status");
  let toldShown = "";

  /** @param {Findings} found */
  const tell = (found) => {
    const key = JSON.stringify(found);
    if (key === toldShown) return;
    toldShown = key;
    const line = (/** @type {string} */ kind, /** @type {string} */ name, /** @type {string} */ words) => {
      const one = document.createElement(kind);
      one.className = name;
      one.textContent = words;
      return one;
    };
    told.replaceChildren(...(found.head === "" ? [] : [line("p", "drv-told-head", found.head)]), ...found.parts.map((part) => {
      const one = document.createElement("div");
      one.className = `drv-told-part drv-told-${part.is}`;
      one.append(line("h3", "drv-told-title", part.title), ...part.says.map((words) => line("p", "drv-told-says", words)));
      return one;
    }));
  };

  const light = () => {
    if (!buttons.some((one) => one.dataset.key === at)) at = buttons[0]?.dataset.key ?? "";
    for (const one of buttons) {
      const lit = one.dataset.key === at;
      if (lit === one.classList.contains("drv-lit")) continue;
      one.classList.toggle("drv-lit", lit);
      if (lit) one.scrollIntoView?.({ block: "nearest" });
    }
  };

  box.addEventListener("focusin", (event) => {
    const key = /** @type {HTMLElement} */ (event.target).dataset?.key;
    if (key === undefined || key === at) return;
    at = key;
    light();
  });
  box.addEventListener("contextmenu", (event) => event.preventDefault());

  return {
    /** @param {Menu} menu @param {string} [first] */
    show(menu, first) {
      if (first !== undefined) at = first;
      if (menu.told !== undefined) tell(menu.told);
      const key = JSON.stringify([menu.title, menu.groups]);
      if (key !== shown) {
        shown = key;
        buttons = [];
        const title = document.createElement("h2");
        title.className = `drv-menu-title${menu.title === "Menu" ? " drv-usual" : ""}`;
        title.textContent = menu.title;
        box.replaceChildren(title, ...menu.groups.map((group) => {
          const part = document.createElement("div");
          part.className = `drv-group${group.label !== "" && group.label.length <= shortLabel ? " drv-short" : ""}`;
          if (group.label !== "") {
            const label = document.createElement("p");
            label.className = "drv-label";
            label.textContent = group.label;
            part.append(label);
          }
          const rows = document.createElement("div");
          rows.className = "drv-rows";
          for (const row of group.rows) {
            const one = document.createElement("button");
            one.type = "button";
            one.className = `drv-row${row.on === true ? " drv-chosen" : ""}${row.more === true ? " drv-further" : ""}${row.off === true ? " drv-off" : ""}`;
            one.dataset.key = row.key;
            one.textContent = row.words;
            if (row.on !== undefined) one.setAttribute("aria-pressed", String(row.on));
            if (row.off === true) one.setAttribute("aria-disabled", "true");
            one.addEventListener(row.hold === true ? "pointerdown" : "click", () => {
              at = row.key;
              light();
              if (row.hold === true) hold(row.key);
              else pick(row.key);
            });
            rows.append(one);
            buttons.push(one);
          }
          part.append(rows);
          return part;
        }), ...(menu.told === undefined ? [] : [told]));
      }
      if (box.hidden) box.hidden = false;
      light();
    },
    hide() {
      if (!box.hidden) box.hidden = true;
      shown = "";
      at = "";
      buttons = [];
      box.replaceChildren();
    },
    /** @param {number} by */
    move(by) {
      if (buttons.length === 0) return;
      const now = buttons.findIndex((one) => one.dataset.key === at);
      at = buttons[(now + by + buttons.length) % buttons.length].dataset.key ?? "";
      light();
    },
    at: () => at,
    open: () => !box.hidden,
  };
}
