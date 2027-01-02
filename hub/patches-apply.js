// @ts-check
import { within } from "./kept.js";
import { clockAt } from "./load-line.js";

/**
 * @typedef {{ kind: string, text: string, until: string, zips: string[], sent: string[], numbers: [number, number] | null, names: string[], left: string[], built: string[], outside: string[], data: number }} Ask
 * @typedef {{ what: string, stage: string, line: string | null, since: string }} Doing
 * @typedef {{ what: string, how: string, at: string, numbers: [number, number] | null, names: string[], todo: string[], said: string[] }} Last
 * @typedef {{ able: boolean, paired: string | null, code: string | null, quiet: boolean, unfinished: boolean, ask: Ask | null, doing: Doing | null, last: Last | null }} Apply
 * @typedef {{ title: string, line: string, list: string[], runs: string[], go: string, does: "offer" | "sign" | "pair" | "", not: string, undo: boolean, said: string[] }} Face
 */

export const applySite = "hub.home";
export const followMs = 4_000;
export const asksMostMs = 150_000;
export const pairMostMs = 60 * 60_000;
export const heldName = "hub-patches-key";
export const pairRun = "bash host/phone-patches.sh pair";
export const needsChrome = "Your fingerprint works at hub.home in Chrome or its installed page, not here.";

/** @type {Face} */
const nothing = { title: "", line: "", list: [], runs: [], go: "", does: "", not: "", undo: false, said: [] };

/** @param {unknown} value @returns {value is Record<string, any>} */
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const areWords = (/** @type {unknown} */ value) => Array.isArray(value) && value.every((one) => typeof one === "string");
const isTime = (/** @type {unknown} */ value) => typeof value === "string" && Number.isFinite(Date.parse(value));
const areNumbers = (/** @type {unknown} */ value) => value === null || (Array.isArray(value) && value.length === 2 && value.every((one) => Number.isSafeInteger(one)));

/** @param {unknown} reply @returns {reply is Apply} */
export function isApply(reply) {
  if (!isObject(reply) || typeof reply.able !== "boolean" || typeof reply.quiet !== "boolean" || typeof reply.unfinished !== "boolean" || !(reply.paired === null || isTime(reply.paired)) || !(reply.code === null || typeof reply.code === "string")) return false;
  const { ask, doing, last } = reply;
  return (
    (ask === null || (isObject(ask) && typeof ask.kind === "string" && typeof ask.text === "string" && isTime(ask.until) && areNumbers(ask.numbers) && Number.isSafeInteger(ask.data) && [ask.zips, ask.sent, ask.names, ask.left, ask.built, ask.outside].every(areWords))) &&
    (doing === null || (isObject(doing) && typeof doing.what === "string" && typeof doing.stage === "string" && (doing.line === null || typeof doing.line === "string") && isTime(doing.since))) &&
    (last === null || (isObject(last) && typeof last.what === "string" && typeof last.how === "string" && isTime(last.at) && areNumbers(last.numbers) && [last.names, last.todo, last.said].every(areWords)))
  );
}

/** @param {[number, number] | null} numbers */
const numbered = (numbers) => (numbers === null ? "" : numbers[0] === numbers[1] ? `${numbers[0]}` : `${numbers[0]} to ${numbers[1]}`);
/** @param {number} count @param {string} one */
const counted = (count, one) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** @param {Ask} ask */
const sentHere = (ask) => ask.sent.map((one) => `Sent here by Claude: ${one}`);

/** @param {Last | null} last @param {number} now @returns {Pick<Face, "title" | "line" | "runs" | "said">} */
function lastWords(last, now) {
  if (last === null) return nothing;
  const at = clockAt(Date.parse(last.at), now);
  const numbers = numbered(last.numbers);
  const jarvis = last.how.endsWith("without jarvis");
  const title = jarvis || last.how === "in" || last.how === "out" ? `${numbers || (last.how.startsWith("in") ? "Everything" : "The last ones")} ${last.how.startsWith("in") ? "went in" : "came out"} at ${at}` : last.how === "no" ? "" : last.how === "late" ? `No answer by ${at}, so nothing changed` : last.how === "nothing" ? "There was nothing to do" : last.how === "put back" ? `${numbers || "They"} went in and came back out at ${at}` : last.how === "half" ? `The run stopped part way at ${at}` : `The run stopped at ${at}, and nothing changed`;
  const why = jarvis ? "Jarvis didn't start again. What it printed says why." : last.how === "put back" ? "The rebuild failed, so the version before is running." : last.how === "stopped" || last.how === "half" ? "What it printed says why." : "";
  return { title, line: [why, last.todo.length > 0 ? "Left to do on the server, in ~/docker:" : ""].filter(Boolean).join(" "), runs: last.todo, said: why === "" ? [] : last.said };
}

/**
 * @param {Apply} view
 * @param {{ ready: number, can: boolean, code: string, asked: boolean, went: boolean, now: number }} here
 * @returns {Face}
 */
export function faceOf(view, here) {
  if (!view.able) return nothing;
  const { ask, doing } = view;
  const held = view.paired !== null && here.code !== "" && view.code === here.code;
  if (!held && here.code !== "" && here.asked) return { ...nothing, title: `This phone's code is ${here.code}`, line: "On the server, in ~/docker, run this. Say yes only if it shows the same code.", runs: [pairRun] };
  if (view.paired === null) return here.ready === 0 ? nothing : here.can ? { ...nothing, go: "Set up my fingerprint", does: "pair", line: "Then you can put these in from here." } : { ...nothing, line: needsChrome };
  const sign = here.can && held;
  const cant = here.can ? "This phone isn't the one that's set up." : needsChrome;
  const again = here.can && !held ? { go: "Set up this phone", does: /** @type {const} */ ("pair") } : {};
  if (view.quiet) return { ...nothing, title: "The server went quiet part way", line: "It may have restarted. Look again to see where it got to.", go: "Look again", does: "offer" };
  if (ask !== null && (ask.kind === "put in" || ask.kind === "take out")) {
    const list = [
      ...ask.names.map((name) => `In: ${name}`),
      ...sentHere(ask),
      ...ask.left.map((why) => `Left out: ${why}`),
      ...(ask.data > 0 ? [ask.kind === "put in" ? `${counted(ask.data, "change")} to how saved data is written, which taking out can't put back` : `${counted(ask.data, "change")} to saved data stays as it is`] : []),
      ...(ask.outside.length > 0 ? [`Runs outside the containers: ${ask.outside.join(", ")}`] : []),
    ];
    const title = ask.kind === "put in" ? `${numbered(ask.numbers)} passed the tests` : `Take ${numbered(ask.numbers)} back out?`;
    const line = `Nothing has changed yet. Waiting until ${clockAt(Date.parse(ask.until), here.now)}.${sign ? "" : ` ${cant}`}`;
    return { ...nothing, title, line, list, go: sign ? (ask.kind === "put in" ? "Put them in" : "Take them out") : "", does: sign ? "sign" : "", not: "Not now" };
  }
  if (doing !== null) {
    const title = doing.stage === "going" ? (doing.what === "undo" ? "Taking them out" : doing.what === "finish" ? "Finishing the last run" : "Putting them in") : doing.what === "undo" ? "Looking at what would come out" : "Testing them on a copy";
    return { ...nothing, title, line: doing.line ?? "Starting", list: [], said: [] };
  }
  const last = lastWords(view.last, here.now);
  const undo = here.went && sign;
  if (ask !== null) {
    const line = ask.kind === "finish" ? "The last run never finished. This carries on from where it stopped." : `Runs the tests for ${counted(ask.zips.length, "zip")}, then asks you again.`;
    return { ...nothing, line: sign ? line : cant, list: sentHere(ask), go: sign ? (ask.kind === "finish" ? "Finish it" : "Test them") : "", does: sign ? "sign" : "", ...(sign ? {} : again), undo: false };
  }
  if (view.unfinished) return { ...nothing, title: "The last run never finished", line: sign ? "" : cant, go: sign ? "Carry on with it" : "", does: sign ? "offer" : "", ...(sign ? {} : again), said: last.said };
  if (here.ready === 0) return { ...nothing, ...last, undo };
  return { ...nothing, ...last, line: last.line || (sign ? "" : cant), go: sign ? "Put them in" : "", does: sign ? "offer" : "", ...(sign ? {} : again), undo };
}

/** @param {ArrayBuffer | Uint8Array} bytes */
export const packed = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** @param {string} text */
export const unpacked = (text) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (one) => one.charCodeAt(0));

/** @param {ArrayBuffer} key */
export async function codeOf(key) {
  const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", key))].map((one) => one.toString(16).padStart(2, "0")).join("").slice(0, 12);
  return `${digest.slice(0, 4)} ${digest.slice(4, 8)} ${digest.slice(8)}`;
}

/** @param {string} id @returns {HTMLElement} */
const part = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const canSign = () => location.origin === `https://${applySite}` && typeof navigator.credentials?.get === "function" && "PublicKeyCredential" in window;

/** @returns {{ id: string, code: string, at: number } | null} */
function held() {
  try {
    const found = JSON.parse(localStorage.getItem(heldName) ?? "null");
    return isObject(found) && typeof found.id === "string" && typeof found.code === "string" && typeof found.at === "number" ? { id: found.id, code: found.code, at: found.at } : null;
  } catch {
    return null;
  }
}

/** @type {Apply | null} */
let view = null;
let ready = 0;
let went = false;
let busy = "";
let trouble = "";
let listening = false;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let soon;
/** @type {() => void} */
let changed = () => {};

/** @returns {Face} */
function face() {
  if (view === null) return nothing;
  const mine = held();
  return faceOf(view, { ready, can: canSign(), code: mine?.code ?? "", asked: mine !== null && Date.now() - mine.at < pairMostMs, went, now: Date.now() });
}

/** @param {string} tag @param {string} name @param {string} text */
function made(tag, name, text) {
  const element = document.createElement(tag);
  element.className = name;
  element.textContent = text;
  return element;
}

/** @param {string} id @param {string} text */
function write(id, text) {
  const line = part(id);
  if (line.textContent !== text) line.textContent = text;
  line.hidden = text === "";
}

function draw() {
  const now = face();
  const go = /** @type {HTMLButtonElement} */ (part("patches-go"));
  const not = /** @type {HTMLButtonElement} */ (part("patches-not"));
  const undo = /** @type {HTMLButtonElement} */ (part("patches-undo"));
  part("patches-apply").hidden = busy === "" && trouble === "" && now.title === "" && now.line === "" && now.go === "" && now.runs.length === 0;
  write("patches-apply-title", now.title);
  write("patches-apply-line", now.line);
  part("patches-apply-list").replaceChildren(...now.list.map((one) => made("li", "", one)));
  part("patches-apply-list").hidden = now.list.length === 0;
  part("patches-apply-runs").replaceChildren(...now.runs.map((one) => made("p", "gp-command", one)));
  part("patches-apply-runs").hidden = now.runs.length === 0;
  part("patches-said-fold").hidden = now.said.length === 0;
  part("patches-said").textContent = now.said.join("\n");
  go.hidden = now.go === "";
  go.textContent = now.go;
  go.className = now.does === "pair" ? "" : "primary";
  go.disabled = busy !== "";
  not.hidden = now.not === "";
  not.textContent = now.not;
  not.disabled = busy !== "";
  part("patches-buttons").hidden = go.hidden && not.hidden;
  undo.hidden = !now.undo;
  undo.disabled = busy !== "";
  write("patches-apply-status", busy !== "" ? busy : trouble);
}

/** @param {string} how @param {string} path @param {unknown} [body] @returns {Promise<Apply | true>} */
async function asked(how, path, body) {
  const response = await fetch(`/api/roadmap/apply${path}`, { method: how, signal: within(asksMostMs), ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
  /** @type {unknown} */
  const reply = await response.json().catch(() => null);
  if (!response.ok) throw new Error(isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`);
  if (isApply(reply)) return reply;
  if (isObject(reply) && reply.sent === true) return true;
  throw new Error("the API's reply wasn't what this page expected");
}

/** @param {string} saying @param {() => Promise<void>} work */
async function doing(saying, work) {
  if (busy !== "") return;
  busy = saying;
  trouble = "";
  draw();
  try {
    await work();
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    trouble = name === "NotAllowedError" || name === "AbortError" ? "No fingerprint, so nothing was done." : name === "TypeError" ? "Couldn't reach the API. If it's being rebuilt, this carries on by itself." : `Couldn't do that: ${error instanceof Error ? error.message : "no reason given"}`;
  }
  busy = "";
  draw();
  if (trouble !== "") await readApply();
  follow();
}

async function sign() {
  const mine = held();
  const ask = view?.ask ?? null;
  if (mine === null || ask === null) return;
  const challenge = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ask.text));
  const found = /** @type {PublicKeyCredential | null} */ (await navigator.credentials.get({ publicKey: { challenge, rpId: applySite, allowCredentials: [{ type: "public-key", id: unpacked(mine.id), transports: ["internal"] }], userVerification: "required", timeout: 60_000 } }));
  if (found === null) throw new DOMException("none", "NotAllowedError");
  const answer = /** @type {AuthenticatorAssertionResponse} */ (found.response);
  const next = await asked("POST", "/proof", { client: packed(answer.clientDataJSON), authenticator: packed(answer.authenticatorData), signature: packed(answer.signature) });
  if (next !== true) view = { ...next, ask: next.ask?.text === ask.text ? null : next.ask };
}

async function pair() {
  const found = /** @type {PublicKeyCredential | null} */ (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { id: applySite, name: "Home Hub patches" },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "patches", displayName: "Home Hub patches" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "discouraged", userVerification: "required" },
      attestation: "none",
      timeout: 60_000,
    },
  }));
  if (found === null) throw new DOMException("none", "NotAllowedError");
  const key = /** @type {AuthenticatorAttestationResponse} */ (found.response).getPublicKey();
  if (key === null) throw new Error("this phone gave a kind of key the server can't check");
  await asked("POST", "/pair", { key: packed(key) });
  localStorage.setItem(heldName, JSON.stringify({ id: packed(found.rawId), code: await codeOf(key), at: Date.now() }));
}

/** @param {"offer" | "undo" | "no"} what */
async function ask(what) {
  const next = await asked("POST", `/${what}`);
  if (next !== true) view = next;
}

function tapped() {
  const { does } = face();
  if (does === "pair") void doing("Waiting for your fingerprint", pair);
  if (does === "sign") void doing("Waiting for your fingerprint", sign);
  if (does === "offer")
    void doing("Checking what's waiting", async () => {
      await ask("offer");
      changed();
    });
}

function follow() {
  clearTimeout(soon);
  const waits = view !== null && (view.doing !== null || view.ask !== null || face().runs[0] === pairRun);
  if (!waits || part("patches-apply").closest("[hidden]") !== null) return;
  soon = setTimeout(() => void (document.hidden ? follow() : readApply()), followMs);
}

/** @param {{ ready: number, went: boolean }} facts */
export function applyFacts(facts) {
  ready = facts.ready;
  went = facts.went;
  draw();
}

/** @param {() => void} whenChanged */
export function showApply(whenChanged) {
  changed = whenChanged;
  if (listening) return;
  listening = true;
  part("patches-go").addEventListener("click", tapped);
  part("patches-not").addEventListener("click", () => void doing("Telling the server", () => ask("no")));
  part("patches-undo").addEventListener("click", () => void doing("Looking at what would come out", () => ask("undo")));
}

export function emptyApply() {
  clearTimeout(soon);
  view = null;
  trouble = "";
  draw();
}

/** @returns {Promise<string>} */
export async function readApply() {
  if (busy !== "") return "";
  const before = view;
  try {
    const response = await fetch("/api/roadmap/apply");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status === 423 || (isObject(reply) && reply.guest === true)) {
      emptyApply();
      return "";
    }
    if (!response.ok || !isApply(reply)) throw new Error("odd");
    if (busy !== "") return "";
    view = reply;
  } catch {
    follow();
    return before?.doing == null ? "Couldn't load whether these can go in from here." : "";
  }
  draw();
  follow();
  if (before !== null && before.last?.at !== view?.last?.at) changed();
  return "";
}
