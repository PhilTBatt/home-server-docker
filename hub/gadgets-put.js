// @ts-check
import { within } from "./kept.js";
import { putPython } from "./pico-boot.js";
import { PicoFault, chromeCould, deviceKind, lookAt, openSerial, pickPico, putOn, readOwn, stopIt, usbHere } from "./pico-usb.js";

export const usbSays = "Plug the Pico into this phone, with a lead that carries data. Leave any batteries off it. Your phone puts the program on, and the Pico runs on its power meanwhile.";
export const chromeSays = "Chrome can do this with the Pico plugged into this phone, but this app or browser can't. Open hub.home in Chrome for that, or do it on a laptop:";
export const heardMostMs = 300_000;
export const lookEveryMs = 4_000;
export const faultSays = {
  none: "No Pico was picked. If Chrome's list was empty, the lead may only carry power: try another, or turn its USB-C end over. Then tap Try again.",
  taken: "Chrome couldn't open the Pico. Pull its lead out and put it back in, tap Try again, and say yes if your phone asks to use it.",
  lost: "The Pico went away part way through. Put its lead back in and tap Try again. Nothing needs typing again.",
  stuck: "The Pico didn't answer. Pull its lead out, put it back in, and tap Try again.",
  strange: "That isn't a Pico with MicroPython on it, as far as I can tell. Check which one you picked, and tap Try again.",
  failed: "The Pico couldn't take it. It said",
};
export const getSays = "This one's new, or you held its button. Getting MicroPython from the hub.";
export const bootedSays = "MicroPython's on, and the Pico has started again. Tap Carry on, then pick it once more when Chrome asks.";
export const pythonMostMs = 75_000;
export const restartedSays = "The Pico restarted by itself before anything was copied, which one with a program running can do. Tap Carry on, then pick it once more when Chrome asks.";
export const plainSays = "This Pico's MicroPython can't use Wi-Fi, so it's a plain Pico or it has the plain Pico's file on it. It needs a Pico W or a Pico 2 W, with the file for that board.";
export const heardSays = "It's on the hub, with its whole program. You can unplug it.";
export const tapSays = "It's on the hub. Close this and tap Update now on its card for the rest of its program.";
export const fetchSays = "The hub's heard it. It's fetching the rest of its program now, so leave it plugged in.";
export const waitSays = "It's restarted. It joins your Wi-Fi by itself, which takes up to a minute or two. Leave it plugged in.";
export const silentSays = "The hub hasn't heard it after five minutes. Look at the Pico's own small light. If it keeps blinking, it can't get on your Wi-Fi: the name or password was wrong. If it blinks and then stays off, it's on your Wi-Fi but can't find the server: the address was wrong. If it never lights, it may be a plain Pico, which has no Wi-Fi. Close this, tap Set it up again and type them afresh.";
const again = "Try again";
const names = /** @type {const} */ (["find", "python", "copy", "wifi", "heard"]);

/**
 * @typedef {import("./gadgets-pico.js").PicoGadget} PicoGadget
 * @typedef {{ name: string, text: string }} SetupFile
 * @typedef {{ mint: () => Promise<SetupFile | string>, put: () => void, joined: () => void, find: () => PicoGadget | null, heard: (gadget: PicoGadget) => string | null, reload: () => Promise<unknown> }} Job
 * @typedef {(typeof names)[number]} Step
 */

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function part(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
const rest = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * @param {unknown} problem
 * @returns {string}
 */
export function faultWords(problem) {
  if (!(problem instanceof PicoFault)) return faultSays.stuck;
  return problem.why === "failed" ? `${faultSays.failed}: ${problem.message.replace(/[^\x20-\x7e]/g, "").slice(0, 200)}` : faultSays[problem.why];
}

/**
 * @param {string} text
 * @param {string} name
 */
export function saveText(text, name) {
  const address = URL.createObjectURL(new Blob([text], { type: "application/octet-stream" }));
  const link = document.createElement("a");
  link.href = address;
  link.download = name;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(address), 10_000);
}

/**
 * @param {"rp2040" | "rp2350"} chip
 * @returns {Promise<ArrayBuffer | string>}
 */
async function getPython(chip) {
  const failed = "Couldn't get MicroPython";
  const signal = within(pythonMostMs);
  try {
    const response = await fetch(`/api/gadgets/pico/python/${chip}`, { signal });
    if (response.ok) return await response.arrayBuffer();
    /** @type {{ error?: unknown } | null} */
    const reply = await response.json().catch(() => null);
    return typeof reply?.error === "string" ? `${failed}: ${reply.error}.` : `${failed}: the hub replied ${response.status}.`;
  } catch {
    return signal.aborted ? `${failed}: it took too long.` : `${failed}: couldn't reach the API.`;
  }
}

export function createPut() {
  let turn = 0;
  /** @type {Job | null} */
  let job = null;
  /** @type {SetupFile | null} */
  let file = null;
  /** @type {{ name: string, text: string } | null} */
  let own = null;
  let letGo = async () => {};
  let booted = false;

  /** @param {Step | "done"} now */
  const at = (now) => {
    const place = now === "done" ? names.length : names.indexOf(now);
    names.forEach((name, one) => {
      const line = part(`gadgets-put-${name}`);
      if (name === "python") line.hidden = !booted && now !== "python";
      line.dataset.state = one < place || (name === "python" && booted) ? "done" : one === place ? "now" : "next";
      if (one === place) line.setAttribute("aria-current", "step");
      else line.removeAttribute("aria-current");
    });
  };

  /**
   * @param {string} words
   * @param {{ again?: string, own?: boolean }} [more]
   */
  const say = (words, more = {}) => {
    if (part("gadgets-put-says").textContent !== words) part("gadgets-put-says").textContent = words;
    part("gadgets-put-share").textContent = "";
    part("gadgets-put-again").hidden = more.again === undefined;
    part("gadgets-put-again").textContent = more.again ?? again;
    part("gadgets-put-own").hidden = more.own !== true;
  };

  /** @param {string} words */
  const far = (words) => void (part("gadgets-put-share").textContent = words);

  /**
   * @param {import("./pico-usb.js").UsbDevice} device
   * @param {"rp2040" | "rp2350"} chip
   * @param {() => boolean} on
   */
  const bare = async (device, chip, on) => {
    booted = false;
    at("python");
    say(getSays);
    const python = await getPython(chip);
    if (!on()) return;
    if (typeof python === "string") return say(python, { again });
    letGo = () => device.close().catch(() => undefined);
    say("Putting MicroPython on. Leave it plugged in.");
    await putPython(device, chip, python, (share) => on() && far(`${Math.round(share * 100)}%`));
    if (!on()) return;
    booted = true;
    at("copy");
    say(bootedSays, { again: "Carry on" });
  };

  /**
   * @param {Job} now
   * @param {() => boolean} on
   */
  const watch = async (now, on) => {
    const gadget = now.find();
    const before = gadget === null ? null : now.heard(gadget);
    at("wifi");
    say(waitSays);
    for (let gone = 0; gone < heardMostMs; gone += lookEveryMs) {
      await rest(lookEveryMs);
      if (!on()) return;
      await now.reload();
      if (!on()) return;
      const seen = now.find();
      const heard = seen === null ? null : now.heard(seen);
      if (seen === null || heard === null || heard === before) continue;
      now.joined();
      const ready = seen.update?.ready === true;
      if (ready && (seen.update?.allowed ?? 0) > 0) {
        at("heard");
        say(fetchSays);
        continue;
      }
      at("done");
      say(ready ? tapSays : heardSays);
      return;
    }
    say(part("gadgets-put-says").textContent === fetchSays ? tapSays : silentSays);
  };

  /** @param {boolean} replace */
  const go = async (replace) => {
    const usb = usbHere();
    const now = job;
    if (usb === null || now === null) return;
    turn += 1;
    const mine = turn;
    const on = () => mine === turn;
    at("find");
    say("Looking for the Pico. If your phone asks to use it, say yes.");
    let shut = async () => {};
    let opened = false;
    try {
      await letGo();
      const device = await pickPico(usb);
      if (!on()) return;
      const kind = deviceKind(device);
      if (kind === "rp2040" || kind === "rp2350") return await bare(device, kind, on);
      const link = await openSerial(device);
      opened = true;
      shut = () => link.close();
      letGo = shut;
      if (!on()) return;
      await stopIt(link);
      const board = await lookAt(link);
      if (!on()) return;
      if (!board.wifi) return say(plainSays, { again });
      if (board.own.length > 0 && !replace) {
        const text = await readOwn(link, board.own);
        if (!on()) return;
        own = { name: board.own.length === 1 ? board.own[0].replace("/", "-") : "pico-copy.txt", text };
        part("gadgets-put-own-files").textContent = board.own.join(", ");
        return say("", { own: true });
      }
      if (file === null) {
        const made = await now.mint();
        if (!on()) return;
        if (typeof made === "string") return say(made, { again });
        file = made;
        await lookAt(link);
      }
      at("copy");
      say(`Copying to the ${board.machine.replace(/^Raspberry Pi /, "").replace(/ with .*$/, "")}. Leave it plugged in.`);
      await putOn(link, file.text, (share) => on() && far(`${Math.round(share * 100)}% sent`), (wrote) => on() && far(`${wrote} ${wrote === 1 ? "file" : "files"} written`));
      await shut();
      if (!on()) return;
      now.put();
      await watch(now, on);
    } catch (problem) {
      if (!on()) return;
      if (problem instanceof PicoFault && problem.why === "lost" && problem.message === "lost" && opened) say(restartedSays, { again: "Carry on" });
      else say(faultWords(problem), { again });
    } finally {
      await shut();
    }
  };

  return {
    here: () => usbHere() !== null,
    chromeCould,
    /** @param {Job} next */
    start(next) {
      job = next;
      file = null;
      own = null;
      booted = false;
      return go(false);
    },
    stop() {
      turn += 1;
      job = null;
      file = null;
      own = null;
      void letGo();
    },
    wire() {
      part("gadgets-put-again").addEventListener("click", () => void go(false));
      part("gadgets-put-replace").addEventListener("click", () => void go(true));
      part("gadgets-put-keep").addEventListener("click", () => {
        if (own !== null) saveText(own.text, own.name);
      });
    },
  };
}
