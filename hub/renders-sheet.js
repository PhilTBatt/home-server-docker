// @ts-check
import { saveWaitMs } from "./half-typed.js";
import { within } from "./kept.js";

export const rendersPollMs = 3_000;
export const notRunningWords = "The picture maker isn't running.";
export const noPicturesWords = "A realistic picture of it, or a short film of it turning.";
export const unreachedWords = "Couldn't reach the hub.";
export const unreadWords = "Couldn't read the hub's reply.";
export const sureWords = "Tap again to delete it";
export const notLoadedWords = { still: "That picture couldn't be loaded.", turn: "That film couldn't be played." };

/**
 * @typedef {"still" | "turn"} Kind
 * @typedef {{ id: string, model: string, title: string, kind: Kind, made: string, seconds: number, bytes: number }} Render
 * @typedef {{ id: string, model: string, title: string, kind: Kind, by: "phone" | "jarvis" | "hub", started: string, done: number, of: number }} RenderJob
 * @typedef {{ model: string, title: string, kind: Kind, says: string, at: string }} RenderFailed
 * @typedef {{ guest: boolean, running: boolean, job: RenderJob | null, failed: RenderFailed | null, renders: Render[] }} RendersReply
 * @typedef {{ id: string, title: string }} Model
 */

/** @type {Readonly<Record<Kind, string>>} */
const nouns = { still: "picture", turn: "film" };
const mostKept = 60;
const madeAt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** @param {unknown} value @param {number} most @returns {value is string} */
function isWords(value, most) {
  return typeof value === "string" && value.trim() !== "" && [...value].length <= most;
}

/** @param {unknown} value @returns {boolean} */
function isTime(value) {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(value) && !Number.isNaN(Date.parse(value));
}

/** @param {unknown} value @returns {boolean} */
function isCount(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isOfModel(value) {
  return isObject(value) && typeof value.model === "string" && /^[0-9a-f]{8}$/.test(value.model) && isWords(value.title, 120) && (value.kind === "still" || value.kind === "turn");
}

/** @param {unknown} value @returns {value is Render} */
export function isRender(value) {
  return isOfModel(value) && typeof value.id === "string" && /^[0-9a-f]{8}$/.test(value.id) && isTime(value.made) && isCount(value.seconds) && isCount(value.bytes);
}

/** @param {unknown} value @returns {value is RenderJob} */
export function isRenderJob(value) {
  if (!isOfModel(value) || typeof value.id !== "string" || !/^[0-9a-f]{8}$/.test(value.id) || !["phone", "jarvis", "hub"].includes(String(value.by)) || !isTime(value.started)) return false;
  return Number.isInteger(value.done) && Number.isInteger(value.of) && Number(value.done) >= 0 && Number(value.of) >= 1 && Number(value.done) <= Number(value.of);
}

/** @param {unknown} reply @returns {reply is RendersReply} */
export function isRendersReply(reply) {
  if (!isObject(reply) || typeof reply.guest !== "boolean" || typeof reply.running !== "boolean" || !Array.isArray(reply.renders) || reply.renders.length > mostKept) return false;
  if (reply.guest) return !reply.running && reply.job === null && reply.failed === null && reply.renders.length === 0;
  if (reply.job !== null && !isRenderJob(reply.job)) return false;
  if (reply.failed !== null && !(isOfModel(reply.failed) && isWords(reply.failed.says, 300) && isTime(reply.failed.at))) return false;
  return reply.renders.every(isRender) && new Set(reply.renders.map((one) => one.id)).size === reply.renders.length;
}

/** @param {RenderJob} job @param {string} model @returns {string} */
export function makingWords(job, model) {
  const what = `the ${nouns[job.kind]}${job.model === model ? "" : ` of ${job.title}`}`;
  if (job.kind === "still") return `Making ${what}. It takes a few minutes.`;
  return job.done === 0 ? `Starting ${what}. It can take up to half an hour.` : `Making ${what}: frame ${job.done} of ${job.of}.`;
}

/** @param {number} seconds @returns {string} */
export function tookWords(seconds) {
  const whole = Math.max(1, Math.round(seconds));
  return whole < 60 ? `took ${whole} s` : `took ${Math.round(whole / 60)} min`;
}

/** @param {Render} render @returns {string} */
export function aboutWords(render) {
  return `${render.kind === "turn" ? "Film" : "Picture"} · ${madeAt.format(new Date(render.made))} · ${tookWords(render.seconds)}`;
}

/** @param {string} title @param {Kind} kind @returns {string} */
export function saveName(title, kind) {
  const plain = title.normalize("NFKD").replace(/\s+/g, " ").replace(/[^\w -]+/g, "").trim().slice(0, 60);
  return `${plain === "" ? "model" : plain}.${kind === "turn" ? "mp4" : "jpg"}`;
}

/** @param {RendersReply} reply @param {string} model @returns {string} */
export function failedWords(reply, model) {
  const { failed } = reply;
  if (failed === null || failed.model !== model || reply.job !== null) return "";
  return reply.renders.some((one) => one.model === model && one.kind === failed.kind && Date.parse(one.made) > Date.parse(failed.at)) ? "" : failed.says;
}

/** @param {string} id @returns {any} */
function part(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

/** @param {string} id @returns {string} */
function fileOf(id) {
  return `/api/renders/${id}/file`;
}

/** @param {string} path @param {{ method: string, body?: unknown }} [how] @returns {Promise<{ status: number, reply: unknown, words: string }>} */
async function ask(path, how) {
  try {
    const response = await fetch(path, { ...(how === undefined ? {} : { method: how.method }), ...(how?.body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(how.body) }), signal: within(saveWaitMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    const error = isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`;
    return { status: response.status, reply, words: response.ok ? "" : error.replace(/\.$/, "") };
  } catch {
    return { status: 0, reply: null, words: "the API couldn't be reached" };
  }
}

/** @type {Model | null} */
let wanted = null;
/** @type {RendersReply | null} */
let held = null;
/** @type {string | null} */
let picked = null;
/** @type {string | null} */
let sure = null;
let strip = "";
let reads = 0;
let asking = false;
let lost = false;
/** @type {ReturnType<typeof setTimeout> | null} */
let polling = null;

/** @param {string} words */
function say(words) {
  lost = false;
  part("renders-line").textContent = words;
}

function rest() {
  if (polling !== null) clearTimeout(polling);
  polling = null;
}

/** @returns {Render[]} */
function mine() {
  return held === null || wanted === null ? [] : held.renders.filter((one) => one.model === wanted?.id);
}

/** @param {"picture" | "film"} which @param {string | null} id */
function load(which, id) {
  const shown = part(`renders-${which}`);
  shown.hidden = id === null;
  const src = id === null ? null : fileOf(id);
  if (shown.getAttribute("src") === src) return;
  if (which === "film") shown.pause();
  if (src === null) shown.removeAttribute("src");
  else shown.setAttribute("src", src);
  if (which === "film") shown.load();
}

/** @param {Render} render @returns {HTMLElement} */
function thumb(render) {
  const row = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "renders-thumb";
  button.setAttribute("aria-label", aboutWords(render));
  button.setAttribute("aria-pressed", String(render.id === picked));
  const shown = /** @type {any} */ (document.createElement(render.kind === "turn" ? "video" : "img"));
  if (render.kind === "turn") {
    shown.muted = true;
    shown.preload = "metadata";
    shown.tabIndex = -1;
    shown.setAttribute("playsinline", "");
    shown.setAttribute("aria-hidden", "true");
  } else {
    shown.alt = "";
    shown.loading = "lazy";
  }
  shown.src = fileOf(render.id);
  button.append(shown);
  if (render.kind === "turn") {
    const name = document.createElement("span");
    name.textContent = "Film";
    button.append(name);
  }
  button.addEventListener("click", () => {
    picked = render.id;
    calm();
    say("");
    draw();
  });
  row.append(button);
  return row;
}

function calm() {
  sure = null;
  part("renders-delete").textContent = "Delete";
}

function drawKept() {
  const renders = mine();
  const now = renders.find((one) => one.id === picked) ?? renders[0] ?? null;
  if (now?.id !== picked) calm();
  picked = now?.id ?? null;
  part("renders-kept").hidden = now === null;
  load("picture", now?.kind === "still" ? now.id : null);
  load("film", now?.kind === "turn" ? now.id : null);
  const save = part("renders-save");
  if (now === null) save.removeAttribute("href");
  else {
    save.href = fileOf(now.id);
    save.setAttribute("download", saveName(now.title, now.kind));
    part("renders-picture").alt = `A Blender picture of ${now.title}`;
    part("renders-film").setAttribute("aria-label", `A Blender film of ${now.title} turning`);
    part("renders-about").textContent = aboutWords(now);
  }
  const list = part("renders-strip");
  list.hidden = renders.length < 2;
  const key = renders.length < 2 ? "" : `${picked} ${renders.map((one) => one.id).join(" ")}`;
  if (key === strip) return;
  const had = list.contains(document.activeElement);
  strip = key;
  list.replaceChildren(...(key === "" ? [] : renders.map(thumb)));
  if (had) list.querySelector('[aria-pressed="true"]')?.focus();
}

function draw() {
  const model = wanted;
  const reply = held;
  const box = part("renders-box");
  box.hidden = model === null || reply === null || reply.guest;
  if (model === null || reply === null || reply.guest) return drawKept();
  const { job } = reply;
  part("renders-start").hidden = job !== null;
  for (const kind of ["still", "turn"]) part(`renders-${kind}`).disabled = asking || !reply.running;
  const failed = failedWords(reply, model.id);
  const note = job !== null ? "" : failed !== "" ? failed : !reply.running ? notRunningWords : mine().length === 0 ? noPicturesWords : "";
  const words = part("renders-note");
  words.textContent = failed !== "" && !reply.running && job === null ? `${failed} ${notRunningWords}` : note;
  words.hidden = note === "";
  words.classList.toggle("is-wrong", failed !== "" && job === null);
  part("renders-making").hidden = job === null;
  if (job !== null) {
    part("renders-making-words").textContent = makingWords(job, model.id);
    part("renders-stop").disabled = asking;
    const bar = part("renders-bar");
    bar.hidden = job.kind === "still" || job.done === 0;
    bar.setAttribute("max", String(job.of));
    bar.setAttribute("value", String(job.done));
  }
  drawKept();
}

function empty() {
  rest();
  reads += 1;
  held = null;
  picked = null;
  asking = false;
  calm();
  say("");
  draw();
}

/** @param {number} status @returns {boolean} */
function shutOut(status) {
  return status === 404 || status === 409 || status === 423;
}

export async function readRenders() {
  const model = wanted;
  if (model === null) return;
  rest();
  const turn = (reads += 1);
  const got = await ask("/api/renders");
  if (turn !== reads || wanted !== model) return;
  const was = held;
  const good = got.status === 200 && isRendersReply(got.reply) ? got.reply : null;
  if (good === null) {
    if (shutOut(got.status)) return empty();
    for (const id of was === null ? ["renders-start", "renders-making", "renders-note", "renders-kept"] : []) part(id).hidden = true;
    part("renders-box").hidden = false;
    say(got.status === 200 ? unreadWords : got.status === 0 ? unreachedWords : `Couldn't read what's been made: ${got.words}.`);
    lost = true;
    if (was !== null && was.job !== null) polling = setTimeout(() => void readRenders(), rendersPollMs);
    return;
  }
  if (good.guest) return empty();
  held = good;
  if (lost) say("");
  const fresh = was?.job === null || was?.job === undefined || was.job.model !== model.id || good.job?.id === was.job.id ? undefined : good.renders.find((one) => one.model === model.id && !was.renders.some((old) => old.id === one.id));
  if (fresh !== undefined) {
    picked = fresh.id;
    calm();
    say(`The ${nouns[fresh.kind]}'s ready.`);
  }
  draw();
  if (good.job !== null) polling = setTimeout(() => void readRenders(), rendersPollMs);
}

/** @param {Kind} kind */
async function start(kind) {
  const model = wanted;
  if (model === null || held === null || asking) return;
  asking = true;
  draw();
  say("Asking the hub…");
  const sent = await ask("/api/renders", { method: "POST", body: { kind, model: model.id } });
  if (wanted !== model) return;
  asking = false;
  if (sent.status === 423) return empty();
  const job = isObject(sent.reply) && isRenderJob(sent.reply.job) ? sent.reply.job : null;
  if (sent.status !== 202 || job === null) {
    say(sent.status === 202 ? unreadWords : `Couldn't start it: ${sent.words}.`);
    draw();
    return readRenders();
  }
  say("");
  rest();
  reads += 1;
  if (held !== null) held = { ...held, job, failed: null };
  draw();
  polling = setTimeout(() => void readRenders(), rendersPollMs);
}

async function stop() {
  const model = wanted;
  if (model === null || asking) return;
  asking = true;
  draw();
  const sent = await ask("/api/renders/job", { method: "DELETE" });
  if (wanted !== model) return;
  asking = false;
  if (sent.status === 423) return empty();
  const stopped = sent.status === 200 && isObject(sent.reply) ? sent.reply.stopped : null;
  say(stopped === true ? "Stopped." : stopped === false ? "There was nothing left to stop." : sent.status === 200 ? unreadWords : `Couldn't stop it: ${sent.words}.`);
  if (stopped === true && held !== null) held = { ...held, job: null };
  draw();
  await readRenders();
}

async function remove() {
  const model = wanted;
  const id = picked;
  if (model === null || id === null) return;
  if (sure !== id) {
    sure = id;
    part("renders-delete").textContent = sureWords;
    return;
  }
  calm();
  const sent = await ask(`/api/renders/${id}`, { method: "DELETE" });
  if (wanted !== model) return;
  if (sent.status === 423) return empty();
  if ((sent.status < 200 || sent.status > 299) && sent.status !== 404) return say(`Couldn't delete it: ${sent.words}.`);
  say("Deleted.");
  if (held !== null) held = { ...held, renders: held.renders.filter((one) => one.id !== id) };
  draw();
  await readRenders();
}

async function toWall() {
  const model = wanted;
  const id = picked;
  if (model === null || id === null) return;
  const sent = await ask("/api/bench/show", { method: "POST", body: { what: "picture", id } });
  if (wanted !== model) return;
  if (sent.status !== 200) return say(`Couldn't put it on the wall: ${sent.words}.`);
  const up = isObject(sent.reply) && sent.reply.wall === "opened";
  if (up) part("modellib-turn").hidden = true;
  say(up ? "It's on the wall." : isObject(sent.reply) && isWords(sent.reply.say, 200) ? sent.reply.say : "The wall didn't open it.");
}

/** @param {Model} model */
export async function offerRenders(model) {
  empty();
  wanted = model;
  await readRenders();
}

let wired = false;

export function showRendersSheet() {
  if (wired) return;
  wired = true;
  part("renders-still").addEventListener("click", () => void start("still"));
  part("renders-turn").addEventListener("click", () => void start("turn"));
  part("renders-stop").addEventListener("click", () => void stop());
  part("renders-wall").addEventListener("click", () => void toWall());
  part("renders-delete").addEventListener("click", () => void remove());
  for (const [id, kind] of /** @type {const} */ ([["renders-picture", "still"], ["renders-film", "turn"]])) {
    part(id).addEventListener("error", () => {
      if (part(id).getAttribute("src") !== null) say(notLoadedWords[kind]);
    });
  }
  part("modellib-sheet").addEventListener("close", () => {
    if (part("modellib-sheet").open) return;
    wanted = null;
    empty();
  });
}
