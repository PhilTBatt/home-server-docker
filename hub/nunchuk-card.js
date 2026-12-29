// @ts-check
import { drawGuide, handPath, isHandNow, pinNames, pinsFor, setNames } from "./nunchuk-guide.js";
import { nunchukPlugged, passNunchuk } from "./nunchuk-pass.js";

/** @typedef {import("./nunchuk-guide.js").HandNow} HandNow */

const everyMs = 2000;
const mostMs = 4000;
const awayMs = 5000;
const steerNames = /** @type {const} */ ({ tilt: "Tilt it", stick: "Use its stick" });

/** @param {string} id @returns {HTMLElement} */
const part = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

let wired = false;
let asked = 0;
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

function draw() {
  const here = nunchukPlugged();
  part("nunchuk-body").hidden = now === null;
  part("nunchuk-where").textContent = lost ? "The hub isn't answering." : refusal !== "" ? refusal : now === null ? "Asking the hub what it does." : whereWords(now, here);
  if (now === null) return;
  part("nunchuk-said").textContent = now.said?.text ?? "";
  drawGuide(part("nunchuk-does"), now.does);
  drawChoices("nunchuk-pins", pinsFor(now).map((pin) => [pin, pinNames[pin]]), now.pin, (pin) => choose({ pin }));
  drawChoices("nunchuk-steers", Object.entries(steerNames), now.steer, (steer) => choose({ steer }));
}

/** @param {Record<string, string> | null} [choice] */
async function ask(choice = null) {
  const number = (asked += 1);
  const signal = AbortSignal.timeout(mostMs);
  try {
    const reply = await fetch(handPath, choice === null ? { cache: "no-store", signal } : { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(choice), signal });
    const got = await reply.json().catch(() => null);
    if (number !== asked) return;
    lost = false;
    refusal = reply.ok ? "" : typeof got?.error === "string" ? got.error : "The hub couldn't do that just now.";
    if (reply.ok && isHandNow(got)) now = got;
  } catch {
    if (number !== asked) return;
    lost = true;
  }
  draw();
}

/** @param {Partial<Record<"pin" | "steer", string>>} change */
function choose(change) {
  if (now !== null) void ask({ pin: now.pin, steer: now.steer, ...change });
}

const seen = () => !document.hidden && part("nunchuk-card").parentElement?.closest("[hidden]") === null;

const handFile = "./nunchuk-app.js";
/** @typedef {ReturnType<typeof import("./nunchuk-app.js").createAppHand>} AppHand */
/** @type {AppHand | null} */
let appHand = null;
/** @type {Promise<AppHand | null> | null} */
let coming = null;

/** @param {boolean} on @param {Parameters<typeof import("./nunchuk-app.js").createAppHand>[0]} levels */
export function showNunchuk(on, levels) {
  part("nunchuk-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  passNunchuk({
    came(set) {
      if (seen()) void ask();
      if (set !== "app") appHand?.unlight();
    },
    at: () => (levels.tab() === "wall" ? "app-wall" : "app"),
    async moves(moves) {
      coming ??= import(handFile).then((file) => file.createAppHand(levels), () => null);
      appHand = await coming;
      if (appHand === null) coming = null;
      appHand?.take(moves);
    },
    refused: () => void (seen() && ask()),
  });
  draw();
  setInterval(() => {
    if (seen()) void ask();
  }, everyMs);
}
