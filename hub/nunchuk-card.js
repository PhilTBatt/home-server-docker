// @ts-check
import { createAirMoves, lookMs } from "./air-moves.js";
import { boardPins, drawGuide, extraNames, handPath, isHandNow, pinNames, pinsFor, setNames } from "./nunchuk-guide.js";
import { nunchukPlugged, passNunchuk } from "./nunchuk-pass.js";

/** @typedef {import("./nunchuk-guide.js").HandNow} HandNow */
/** @typedef {import("./nunchuk-guide.js").ExtraDo} ExtraDo */

const everyMs = 2000;
const mostMs = 4000;
const awayMs = 5000;
const openMs = 400;
const litMs = 900;
const steerNames = /** @type {const} */ ({ tilt: "Tilt it", stick: "Use its stick" });

/** @param {string} id @returns {HTMLElement} */
const part = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

let wired = false;
let asked = 0;
let savedAt = 0;
let answeredTo = 0;
/** @type {HandNow | null} */
let now = null;
let lost = false;
let refusal = "";

/** @param {HandNow} hand @param {boolean} here @returns {string} */
export function whereWords(hand, here) {
  if (here) return `Plugged into this device. It works ${setNames[hand.set].toLowerCase()} now.`;
  if (hand.heardMs !== null && hand.heardMs < awayMs) return `It works ${setNames[hand.set].toLowerCase()} now.`;
  if (hand.heardMs === null) return "The hub hasn't heard it since it started. Plug it into this device, or switch on the one you added on the Gadgets page.";
  return "The hub can't hear it just now. This is what it'll do when it's back.";
}

/** @param {string} id @param {readonly [string, string][]} all @param {string} chosen @param {(key: string) => void} choose */
function drawChoices(id, all, chosen, choose) {
  const box = part(id);
  const key = JSON.stringify(all);
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    box.replaceChildren(...all.map(([value, words]) => {
      const one = document.createElement("button");
      one.type = "button";
      one.className = "segment";
      one.dataset.value = value;
      one.textContent = words;
      one.addEventListener("click", () => choose(value));
      return one;
    }));
  }
  for (const one of box.querySelectorAll("button")) one.setAttribute("aria-pressed", String(/** @type {HTMLElement} */ (one).dataset.value === chosen));
}

/** @param {HandNow} hand */
function drawExtras({ extras = [], lights }) {
  part("nunchuk-extra").hidden = extras.length === 0;
  const list = part("nunchuk-extras");
  if (list.children.length !== extras.length) {
    list.replaceChildren(...extras.map((one, index) => {
      const row = document.createElement("li");
      const light = document.createElement("span");
      const name = document.createElement("label");
      const pin = document.createElement("span");
      const chooser = document.createElement("select");
      light.className = "nunchuk-light";
      chooser.id = `nunchuk-extra-${index + 1}`;
      name.setAttribute("for", chooser.id);
      name.textContent = `Button ${index + 1}`;
      pin.className = "small";
      pin.textContent = `GP${one.gpio}, pin ${boardPins[one.gpio] ?? "?"}`;
      name.append(pin);
      chooser.append(...Object.keys(extraNames).map((value) => {
        const option = document.createElement("option");
        option.value = value;
        return option;
      }));
      chooser.addEventListener("change", () => chooseExtra(index, /** @type {ExtraDo} */ (chooser.value)));
      row.append(light, name, chooser);
      return row;
    }));
  }
  for (const [index, one] of extras.entries()) {
    const [light, , chooser] = /** @type {[HTMLElement, HTMLElement, HTMLSelectElement]} */ (/** @type {unknown} */ (list.children[index]?.children));
    const lit = one.pressedMs !== null && one.pressedMs < litMs;
    light.dataset.lit = String(lit);
    light.setAttribute("role", "img");
    light.setAttribute("aria-label", lit ? "Pressed" : one.pressedMs === null ? "Not pressed yet" : "Not pressed now");
    for (const option of chooser.children) {
      const does = /** @type {ExtraDo} */ (/** @type {HTMLOptionElement} */ (option).value);
      const words = does === "lights" && lights !== true ? `${extraNames.lights} (none yet)` : extraNames[does];
      if (option.textContent !== words) option.textContent = words;
    }
    if (document.activeElement !== chooser || asked === savedAt) chooser.value = one.does;
  }
}

function draw() {
  const here = nunchukPlugged();
  part("nunchuk-body").hidden = now === null;
  part("nunchuk-where").textContent = lost ? "The hub isn't answering." : refusal !== "" ? refusal : now === null ? "Asking the hub what it does." : whereWords(now, here);
  if (now === null) return;
  part("nunchuk-said").textContent = now.said?.text ?? "";
  drawGuide(part("nunchuk-does"), now.does);
  drawChoices("nunchuk-pins", pinsFor(now).map((pin) => [pin, pinNames[pin]]), now.pin, (pin) => choose({ pin }));
  drawChoices("nunchuk-steers", Object.entries(steerNames), now.steer, (steer) => choose({ steer }));
  drawExtras(now);
}

/** @param {Record<string, unknown> | null} [choice] @param {() => void} [undo] */
async function ask(choice = null, undo = () => undefined) {
  const number = (asked += 1);
  if (choice !== null) savedAt = number;
  const signal = AbortSignal.timeout(mostMs);
  try {
    const reply = await fetch(handPath, choice === null ? { cache: "no-store", signal } : { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(choice), signal });
    const got = await reply.json().catch(() => null);
    if (number !== asked) return;
    answeredTo = number;
    lost = false;
    refusal = reply.ok ? "" : typeof got?.error === "string" ? got.error : "The hub couldn't do that just now.";
    if (reply.ok && isHandNow(got)) now = got;
    if (!reply.ok) undo();
  } catch {
    if (number !== asked) return;
    answeredTo = number;
    lost = true;
    undo();
  }
  draw();
}

/** @param {Partial<Record<"pin" | "steer", string>>} change */
function choose(change) {
  if (now !== null) void ask({ pin: now.pin, steer: now.steer, ...change });
}

/** @param {number} index @param {ExtraDo} does */
function chooseExtra(index, does) {
  if (now?.extras === undefined) return;
  const before = now.extras;
  const extras = before.map((one, at) => (at === index ? { ...one, does } : one));
  now = { ...now, extras };
  void ask({ extras: extras.map((one) => one.does) }, () => {
    if (now?.extras === extras) now = { ...now, extras: before };
  });
}

const seen = () => !document.hidden && part("nunchuk-card").parentElement?.closest("[hidden]") === null;

const handFile = "./nunchuk-app.js";
/** @typedef {ReturnType<typeof import("./nunchuk-app.js").createAppHand>} AppHand */
/** @type {AppHand | null} */
let appHand = null;
/** @type {Promise<AppHand | null> | null} */
let coming = null;

/** @type {ReturnType<typeof createAirMoves> | null} */
let air = null;

export function loadAirMoves() {
  air?.tick();
}

/** @param {boolean} on @param {Parameters<typeof import("./nunchuk-app.js").createAppHand>[0]} levels */
export function showNunchuk(on, levels) {
  part("nunchuk-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  air = createAirMoves(() => seen() && !part("nunchuk-card").hidden);
  passNunchuk({
    drew: air.drew,
    came(set) {
      if (seen()) void ask();
      if (set !== "app") appHand?.unlight();
    },
    at: () => (levels.wall() ? "app-wall" : "app"),
    async moves(moves) {
      coming ??= import(handFile).then((file) => file.createAppHand(levels), () => null);
      appHand = await coming;
      if (appHand === null) coming = null;
      appHand?.take(moves);
    },
    refused: () => void (seen() && ask()),
  });
  draw();
  setInterval(air.tick, lookMs);
  setInterval(() => {
    if (seen()) void ask();
  }, everyMs);
  setInterval(() => {
    if (/** @type {HTMLDetailsElement} */ (part("nunchuk-extra")).open && asked === answeredTo && seen()) void ask();
  }, openMs);
}
