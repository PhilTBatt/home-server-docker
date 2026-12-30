// @ts-check
import { within } from "./kept.js";

export const setUpCommand = "sudo bash host/bluetooth-setup.sh";
export const lookOpenMs = 60_000;
export const lookShutMs = 5 * 60_000;
export const quickMs = 1_200;
export const quietAfterMs = 20_000;
export const waitsForMs = 5 * 60_000;
export const slowStartSeconds = 8;
export const refusalMs = 12_000;
export const sendMostMs = 20_000;
export const pairSays = "Pair a controller";
export const onSays = "Turn Bluetooth on";
export const failedSays = "Couldn't ask the hub about Bluetooth.";
const nameless = "A controller with no name";

/** @type {Record<string, { say: string, run?: string }>} */
export const needWords = {
  hardware: { say: "Linux can't see any Bluetooth on the server, so nothing can be paired with it." },
  hard: { say: "Bluetooth is held off by a key or a slider on the server itself, a flight mode key say. Turn it on there: nothing typed can." },
  bluez: { say: "Ubuntu's Bluetooth service isn't installed on the server.", run: `sudo apt install bluez && ${setUpCommand}` },
  switch: { say: "The server's Bluetooth is switched off in a way only you can change.", run: setUpCommand },
  service: { say: "Ubuntu's Bluetooth service isn't running on the server.", run: setUpCommand },
  refused: { say: "The server doesn't let your user use its Bluetooth.", run: "sudo usermod -aG bluetooth $USER" },
  quiet: { say: "The server's Bluetooth service isn't answering, or not in time.", run: "sudo systemctl restart bluetooth" },
  lines: { say: "An Xbox pad can pair and then only flash: two lines it needs aren't in the server's Bluetooth settings.", run: setUpCommand },
};

/** @type {Record<string, { say: string, run?: string }>} */
export const troubleWords = {
  old: { say: "The server's runner is from before it could do this.", run: "sudo install host/runner.sh /usr/local/bin/home-hub-runner" },
  asleep: { say: "The server's runner didn't pick this up in two minutes, so it may not be switched on.", run: 'sudo systemctl enable --now "home-hub-runner@$USER.path"' },
  failed: { say: "The server couldn't do it. This shows why:", run: 'journalctl -u "home-hub-runner@$USER" -n 20' },
  off: { say: "Bluetooth didn't turn on. This shows why:", run: "sudo journalctl -u bluetooth -n 20" },
  stopped: { say: "The server's Bluetooth kept stopping the search. Restart it, then try again.", run: "sudo systemctl restart bluetooth" },
  unanswered: { say: "The server's Bluetooth stopped answering part-way, so how that went isn't certain. Restart it, then look again.", run: "sudo systemctl restart bluetooth" },
};

const stamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const hidden = /[\u0000-\u001f\u007f-\u009f\u00a0\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const padShape = /^[0-9a-f]{12}$/;
const wordShape = /^[a-z]{1,16}$/;

/**
 * @typedef {"look" | "on" | "pair" | "forget"} Ask
 * @typedef {{ id: string, name: string, connected: boolean }} Paired
 * @typedef {{ what: Ask, step: string, seconds: number, others: number }} Doing
 * @typedef {{ what: Ask, said: string, name: string | null, found: number, others: number, again: boolean, at: string, heard: boolean }} Last
 * @typedef {{ at: string | null, on: boolean | null, needs: string[], pads: Paired[], service: "none" | "quiet" | "on", doing: Doing | null, last: Last | null }} BluetoothReply
 * @typedef {{ say: string[], run: string[] }} Box
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isName = (/** @type {unknown} */ value) => typeof value === "string" && value !== "" && value.length <= 40 && !hidden.test(value);
const isStamp = (/** @type {unknown} */ value) => typeof value === "string" && stamp.test(value) && Number.isFinite(Date.parse(value));
const isCount = (/** @type {unknown} */ value) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isAsk = (/** @type {unknown} */ value) => value === "look" || value === "on" || value === "pair" || value === "forget";
const isWord = (/** @type {unknown} */ value) => typeof value === "string" && wordShape.test(value);

/**
 * @param {unknown} reply
 * @returns {reply is BluetoothReply}
 */
export function isBluetoothReply(reply) {
  if (!isObject(reply) || !(reply.at === null || isStamp(reply.at)) || !(reply.on === null || typeof reply.on === "boolean")) return false;
  if (!Array.isArray(reply.needs) || reply.needs.length > 16 || !reply.needs.every(isWord) || !["none", "quiet", "on"].includes(/** @type {string} */ (reply.service))) return false;
  if (!Array.isArray(reply.pads) || reply.pads.length > 16 || !reply.pads.every((one) => isObject(one) && typeof one.id === "string" && padShape.test(one.id) && isName(one.name) && typeof one.connected === "boolean")) return false;
  const { doing, last } = reply;
  if (doing !== null && !(isObject(doing) && isAsk(doing.what) && isWord(doing.step) && isCount(doing.seconds) && isCount(doing.others))) return false;
  return last === null || (isObject(last) && isAsk(last.what) && isWord(last.said) && (last.name === null || isName(last.name)) && isCount(last.found) && isCount(last.others) && typeof last.again === "boolean" && isStamp(last.at) && typeof last.heard === "boolean");
}

/**
 * @param {BluetoothReply} reply
 * @returns {boolean}
 */
export const isStuck = (reply) => reply.needs.some((need) => need !== "lines") || (reply.at === null && (reply.last?.said === "old" || reply.last?.said === "asleep"));

/**
 * @param {BluetoothReply} reply
 * @returns {Box}
 */
export function boxOf(reply) {
  const parts = [...reply.needs.map((need) => needWords[need]), ...(reply.last === null ? [] : [troubleWords[reply.last.said]])].filter((one) => one !== undefined);
  return { say: parts.map((one) => one.say), run: parts.flatMap((one) => (one.run === undefined ? [] : [one.run])).filter((run, at, all) => all.indexOf(run) === at && !all.some((other) => other !== run && other.endsWith(`&& ${run}`))) };
}

/**
 * @param {BluetoothReply} reply
 * @returns {string}
 */
export function sumWords(reply) {
  if (reply.doing !== null && reply.doing.what === "pair") return "Looking for a controller";
  if (isStuck(reply)) return "Needs something set up first";
  if (reply.at === null) return reply.doing === null ? "Not looked at yet" : "Looking";
  if (reply.on !== true) return "Off";
  const count = reply.pads.length;
  const joined = reply.pads.filter((one) => one.connected).length;
  if (count === 0) return "On, with no controller paired";
  if (count === 1) return `On, with 1 controller paired, ${joined === 1 ? "connected" : "not connected"}`;
  return `On, with ${count} controllers paired, ${joined === 0 ? "none" : joined} connected`;
}

/**
 * @param {BluetoothReply} reply
 * @returns {string}
 */
export function shortWords(reply) {
  if (reply.doing !== null && reply.doing.what === "pair") return "Pairing";
  if (isStuck(reply)) return "Not set up";
  if (reply.at === null) return reply.doing === null ? "Not looked at" : "Looking";
  if (reply.on !== true) return "Off";
  const joined = reply.pads.filter((one) => one.connected).length;
  return joined === 0 ? "On" : `${joined} connected`;
}

/**
 * @param {BluetoothReply} reply
 * @returns {string}
 */
export function nowWords(reply) {
  if (isStuck(reply) || reply.on === null) return `${sumWords(reply)}.`;
  if (!reply.on) return "Bluetooth is off on the server.";
  return reply.pads.length === 0 ? "Bluetooth is on, with no controller paired." : "Bluetooth is on. Paired with the server:";
}

const others = (/** @type {number} */ count) => (count === 1 ? "1 other thing" : `${count} other things`);

/**
 * @param {Doing} doing
 * @returns {string}
 */
export function doingWords(doing) {
  if (doing.what === "look") return "";
  if (doing.step === "asked" || doing.what !== "pair") return doing.seconds >= slowStartSeconds ? "Waiting for the server's runner to start." : doing.what === "on" ? "Turning Bluetooth on." : doing.what === "forget" ? "Forgetting it." : "Asking the server.";
  if (doing.step === "pairing") return "Found one. Pairing with it.";
  if (doing.step === "connecting") return "Paired. Connecting to it.";
  if (doing.step === "ended") return "Nearly done.";
  return `Looking for a controller, for a minute at most. Its light should be flashing fast.${doing.others === 0 ? "" : ` ${others(doing.others)} nearby, left alone.`}`;
}

/**
 * @param {BluetoothReply} reply
 * @param {number} now
 * @returns {string}
 */
export function endWords(reply, now) {
  const { last } = reply;
  if (last === null || last.said in troubleWords) return "";
  const name = last.name ?? nameless;
  const again = "Hold its pair button until its light flashes fast, keep it near the server, and tap Pair a controller again.";
  const how = `${last.found > 1 ? ` ${last.found} were asking, so this is the nearest one.` : ""}${last.again ? " It was paired already, so it was forgotten and paired afresh." : ""}`;
  if (last.said === "paired" || last.said === "apart") {
    if (last.heard) return `${name} is working: the hub heard a button.`;
    if (last.said === "apart") return `Paired with ${name}, but it isn't connected.${how} Press its middle button to wake it. If nothing changes, tap Forget beside it and pair it again.`;
    if (reply.service === "none") return `Paired with ${name}, and it's connected.${how} Its buttons do nothing yet, because the server's pad service hasn't joined the hub. On the server, in ~/docker, bash host/pad.sh status says what's left.`;
    if (reply.service === "quiet") return `Paired with ${name}, and it's connected.${how} The server's pad service has gone quiet, so its buttons do nothing yet. On the server, in ~/docker, bash host/pad.sh status says what's wrong.`;
    if (now - Date.parse(last.at) < quietAfterMs) return `Paired with ${name}.${how} Now press any button on it.`;
    return `Paired with ${name}, but the hub hasn't heard a button from it yet. Press one. ${reply.needs.includes("lines") ? "If its light still flashes fast, that's the two missing lines above: put them in, then tap Forget beside it and pair it again." : "If its light still flashes fast, tap Forget beside it, hold its pair button and pair it again."}`;
  }
  /** @type {Record<string, string>} */
  const words = {
    on: "Bluetooth is on.",
    needs: "That needs something set up on the server first.",
    nothing: `No controller was found in a minute.${last.others === 0 ? "" : ` ${others(last.others)} nearby, and none of them was a game controller.`} ${again}`,
    forgotten: `${name} was paired already, so it was forgotten to pair it afresh, and then it went quiet. ${again}`,
    refused: `${name} was found, but it wouldn't pair in three tries. ${again}`,
    gone: `${name} was found, then went quiet before it had paired. ${again}`,
    locked: "The hub was locked down, so nothing was paired.",
    other: "What answered turned out not to be a game controller, so the server forgot it again.",
    loose: `${name} paired, but the server wasn't given a key to know it by next time, so it was forgotten again. ${again}`,
    away: `${name} is forgotten. It has to be paired again to work here.`,
    kept: `The server wouldn't let go of ${name}. Try Forget once more.`,
    unknown: "That controller isn't paired with the server any more.",
    lost: "The server's answer was lost, so how that went isn't known. Look again.",
    slow: "The server took too long to answer, so how that went isn't known. Look again.",
  };
  return words[last.said] ?? "That ended in a way this page doesn't know. Look again.";
}

/**
 * @param {BluetoothReply} reply
 * @param {number} now
 * @returns {boolean}
 */
export function waitsForPress(reply, now) {
  return reply.last !== null && (reply.last.said === "paired" || reply.last.said === "apart") && !reply.last.heard && now - Date.parse(reply.last.at) < waitsForMs;
}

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
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {string} className
 * @param {string} [text]
 * @returns {HTMLElementTagNameMap[K]}
 */
function made(tag, className, text) {
  const one = document.createElement(tag);
  if (className !== "") one.className = className;
  if (text !== undefined) one.textContent = text;
  return one;
}

/** @type {BluetoothReply | null} */
let shown = null;
let offSays = "";
let refusal = "";
let refusedAt = Number.NEGATIVE_INFINITY;
let askedAt = Number.NEGATIVE_INFINITY;
let drawn = "";
let sending = false;
let quietly = false;
/** @type {["POST" | "DELETE", string] | null} */
let tapped = null;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let soon;
/** @type {() => boolean} */
let away = () => false;

/**
 * @param {string} id
 * @param {string} text
 */
function write(id, text) {
  const line = part(id);
  if (line.textContent !== text) line.textContent = text;
}

/**
 * @param {Box} box
 */
function drawBox(box) {
  const at = part("gadgets-bt-needs");
  at.hidden = box.say.length === 0;
  const lines = box.say.map((text) => made("p", "", text));
  if (box.run.length > 0) lines.push(made("p", "small", `On the server, in ~/docker, run ${box.run.length === 1 ? "this" : "these, one at a time"}:`), ...box.run.map((run) => made("p", "gp-command", run)));
  at.replaceChildren(...lines);
}

/**
 * @param {Paired[]} pads
 * @param {boolean} busy
 */
function drawPads(pads, busy) {
  part("gadgets-bt-pads").replaceChildren(...pads.map((pad) => {
    const row = made("li", "rl-head gp-paired");
    const words = made("div", "");
    words.append(made("p", "rl-name", pad.name), made("p", "small rl-line", pad.connected ? "Connected" : "Not connected"));
    const forget = made("button", "rl-button", "Forget");
    forget.type = "button";
    forget.disabled = busy;
    forget.setAttribute("aria-label", `Forget ${pad.name} on the server's Bluetooth`);
    forget.addEventListener("click", () => {
      if (window.confirm(`Forget ${pad.name}? The server won't know it, so it has to be paired again to work here. Its buttons on this page are kept.`)) void send("DELETE", pad.id);
    });
    row.append(words, forget);
    return row;
  }));
}

/**
 * @param {number} now
 */
function draw(now) {
  const box = part("gadgets-bluetooth");
  box.hidden = shown === null && offSays === "";
  if (shown === null) {
    drawn = "";
    for (const id of ["gadgets-bt-how", "gadgets-bt-go", "gadgets-bt-look"]) part(id).hidden = true;
    write("gadgets-bt-sub", offSays === "" ? "" : "Not set up");
    write("gadgets-bt-now", offSays === "" ? "" : `${offSays}.`);
    write("gadgets-bt-said", "");
    drawBox({ say: [], run: [] });
    part("gadgets-bt-pads").replaceChildren();
    return;
  }
  const stuck = isStuck(shown);
  const busy = (sending && !quietly) || (shown.doing !== null && shown.doing.what !== "look");
  if (now - refusedAt >= refusalMs) refusal = "";
  write("gadgets-bt-sub", shortWords(shown));
  write("gadgets-bt-now", nowWords(shown));
  const how = part("gadgets-bt-how");
  how.hidden = stuck || busy || shown.on !== true;
  const go = /** @type {HTMLButtonElement} */ (part("gadgets-bt-go"));
  go.hidden = stuck || shown.on === null;
  go.disabled = busy;
  write("gadgets-bt-go", shown.on === false ? onSays : pairSays);
  const look = /** @type {HTMLButtonElement} */ (part("gadgets-bt-look"));
  look.hidden = !stuck && shown.on !== null;
  look.disabled = sending || shown.doing !== null;
  write("gadgets-bt-said", refusal !== "" ? refusal : shown.doing !== null && shown.doing.what !== "look" ? doingWords(shown.doing) : endWords(shown, now));
  const key = JSON.stringify([boxOf(shown), shown.pads, busy]);
  if (key === drawn) return;
  drawn = key;
  const held = document.activeElement?.getAttribute?.("aria-label") ?? null;
  drawBox(boxOf(shown));
  drawPads(shown.pads, busy);
  if (held !== null) /** @type {HTMLElement | undefined} */ ([...part("gadgets-bt-pads").querySelectorAll("button")].find((one) => one.getAttribute("aria-label") === held))?.focus();
}

/**
 * @param {unknown} reply
 * @returns {string}
 */
const errorOf = (reply) => (isObject(reply) && typeof reply.error === "string" ? reply.error : "the API didn't say why");

/**
 * @param {"POST" | "DELETE"} method
 * @param {string} what
 * @param {boolean} [quiet]
 */
async function send(method, what, quiet = false) {
  if (sending) {
    if (quiet || !quietly) return;
    tapped = [method, what];
    quietly = false;
    draw(Date.now());
    return;
  }
  sending = true;
  quietly = quiet;
  if (!quiet) refusal = "";
  draw(Date.now());
  try {
    const response = await fetch(`/api/gadgets/bluetooth/${what}`, { method, signal: within(sendMostMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.ok && isBluetoothReply(reply)) {
      if (shown !== null) shown = reply;
    } else if (!quiet) {
      refusal = `Couldn't do that: ${errorOf(reply)}.`;
      refusedAt = Date.now();
    }
  } catch {
    if (!quiet) {
      refusal = "Couldn't reach the API.";
      refusedAt = Date.now();
    }
  }
  sending = false;
  const next = tapped;
  tapped = null;
  if (next !== null && shown !== null) return void send(...next);
  draw(Date.now());
  readSoon();
}

function readSoon() {
  clearTimeout(soon);
  const now = Date.now();
  if (shown === null || away() || (shown.doing === null && !waitsForPress(shown, now))) return;
  soon = setTimeout(() => void readBluetooth(), quickMs);
}

/**
 * @param {number} now
 */
function lookIfOld(now) {
  if (shown === null || shown.doing !== null || sending || away()) return;
  const gap = /** @type {HTMLDetailsElement} */ (part("gadgets-bluetooth")).open ? lookOpenMs : lookShutMs;
  if (now - askedAt < gap || (shown.at !== null && now - Date.parse(shown.at) < gap)) return;
  askedAt = now;
  void send("POST", "look", true);
}

/**
 * @returns {Promise<string | null>}
 */
export async function readBluetooth() {
  try {
    const response = await fetch("/api/gadgets/bluetooth");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status === 404 || response.status === 423) {
      emptyBluetooth(response.status === 404 ? errorOf(reply) : "");
      return null;
    }
    if (!response.ok) return `${failedSays.slice(0, -1)}: ${errorOf(reply)}.`;
    if (isObject(reply) && reply.guest === true) {
      emptyBluetooth();
      return null;
    }
    if (!isBluetoothReply(reply)) return "Couldn't read the API's reply.";
    shown = reply;
    offSays = "";
  } catch {
    return "Couldn't reach the API.";
  }
  const now = Date.now();
  draw(now);
  readSoon();
  lookIfOld(now);
  return null;
}

/**
 * @param {string} [why]
 */
export function emptyBluetooth(why = "") {
  clearTimeout(soon);
  shown = null;
  offSays = why;
  refusal = "";
  draw(Date.now());
}

export function stopBluetooth() {
  clearTimeout(soon);
}

/**
 * @param {() => boolean} isAway
 */
export function wireBluetooth(isAway) {
  away = isAway;
  part("gadgets-bt-go").addEventListener("click", () => void send("POST", shown?.on === false ? "on" : "pair"));
  part("gadgets-bt-look").addEventListener("click", () => void send("POST", "look"));
  part("gadgets-bluetooth").addEventListener("toggle", () => lookIfOld(Date.now()));
}
