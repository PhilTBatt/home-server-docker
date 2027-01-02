// @ts-check
import { createHalfTyped, halfTypedWords, openAgainWords, saveWaitMs, stillTypingWords } from "./half-typed.js";
import { within } from "./kept.js";
import { clearLoad, sayLoad } from "./load-line.js";
import { createSeeAll } from "./see-all.js";
import { savedSize, sizesShown, startSizes, takeSizes, typeSize } from "./parts-sizes.js";
import { createFormKey, newSaveKey, saveKeyHeader } from "./save-key.js";

/**
 * @typedef {ReturnType<typeof import("./sheets.js").createSheets>} Sheets
 */

/**
 * @typedef {object} PartDeal
 * @property {string} words
 * @property {number | null} most
 */

/**
 * @typedef {object} Part
 * @property {string} id
 * @property {string} name
 * @property {string | null} code
 * @property {number} count
 * @property {number | null} want
 * @property {string | null} place
 * @property {PartDeal | null} deal
 * @property {boolean} missing
 */

/**
 * @typedef {object} PartsView
 * @property {Part[]} parts
 * @property {number} kinds
 * @property {number} missing
 * @property {number} most
 * @property {true} [damaged]
 */

/**
 * @typedef {object} PartInputs
 * @property {string} name
 * @property {string} code
 * @property {string} count
 * @property {string} want
 * @property {string} place
 * @property {string} words
 * @property {string} most
 */

/**
 * @typedef {{ rawValue: string }} Barcode
 * @typedef {{ detect(source: HTMLVideoElement): Promise<Barcode[]> }} Detector
 * @typedef {{ new (options?: { formats: string[] }): Detector, getSupportedFormats(): Promise<string[]> }} DetectorMaker
 */

export const codePattern = /^[A-Za-z0-9][A-Za-z0-9._/:+-]*$/;
const namePattern = /^[A-Za-z0-9][A-Za-z0-9 .,:+&()'/_-]*$/;
const placePattern = /^[A-Za-z0-9][A-Za-z0-9 .:/_-]*$/;
const wordsPattern = /^[A-Za-z0-9][A-Za-z0-9 .+/-]*$/;
const idPattern = /^[0-9a-f]{8}$/;
const countWaitMs = 10_000;
export const damagedWords = "The drawer's list can't be read, so nothing in it is shown or changed until api/data/parts.json on the server is fixed or removed.";
export const unreadWords = "Not read yet.";
export const noneFitsWords = "Nothing in the drawer fits that.";
const scanFormats = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "code_93", "itf", "codabar", "qr_code", "data_matrix"];

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function isText(value, most) {
  return typeof value === "string" && value.length >= 1 && value.length <= most;
}

/**
 * @param {unknown} value
 * @param {number} least
 * @returns {boolean}
 */
function isWhole(value, least) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= least && value <= 99_999;
}

/**
 * @param {unknown} value
 * @returns {value is Part}
 */
export function isPart(value) {
  if (!isObject(value)) return false;
  const deal = value.deal;
  const dealOk = deal === null || (isObject(deal) && isText(deal.words, 100) && (deal.most === null || (typeof deal.most === "number" && deal.most > 0 && deal.most <= 100_000)));
  return (
    typeof value.id === "string" &&
    idPattern.test(value.id) &&
    isText(value.name, 40) &&
    (value.code === null || isText(value.code, 48)) &&
    isWhole(value.count, 0) &&
    (value.want === null || isWhole(value.want, 1)) &&
    (value.place === null || isText(value.place, 20)) &&
    dealOk &&
    typeof value.missing === "boolean"
  );
}

/**
 * @param {unknown} reply
 * @returns {reply is PartsView}
 */
export function isPartsView(reply) {
  return isObject(reply) && Array.isArray(reply.parts) && reply.parts.length <= 500 && reply.parts.every(isPart) && isWhole(reply.kinds, 0) && isWhole(reply.missing, 0) && isWhole(reply.most, 1) && (reply.damaged === undefined || reply.damaged === true);
}

/**
 * @param {PartsView} view
 * @returns {string}
 */
export function summaryText(view) {
  if (view.damaged === true) return damagedWords;
  if (view.kinds === 0) return "Nothing in the drawer yet. Scan or type a part's code, or add one by hand.";
  const kinds = view.kinds === 1 ? "1 kind of part" : `${view.kinds} kinds of part`;
  return view.missing === 0 ? `${kinds}, none missing.` : `${kinds}, ${view.missing} missing.`;
}

/**
 * @param {Part} part
 * @param {string | null} [size]
 * @returns {string}
 */
export function partDetail(part, size = null) {
  const bits = [part.want === null ? `${part.count}` : `${part.count} of ${part.want}`];
  if (part.place !== null) bits.push(part.place);
  if (size !== null) bits.push(size);
  if (part.missing) bits.push(part.deal === null ? "missing" : "missing, watched for deals");
  return bits.join(" · ");
}

/**
 * @param {readonly Part[]} parts
 * @param {string} filter
 * @returns {Part[]}
 */
export function filtered(parts, filter) {
  const words = filter.trim().toLowerCase().split(/\s+/).filter((word) => word !== "");
  if (words.length === 0) return [...parts];
  return parts.filter((part) => {
    const text = [part.name, part.code ?? "", part.place ?? ""].join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/**
 * @param {readonly Barcode[]} found
 * @returns {string | null}
 */
export function pickCode(found) {
  for (const one of found) {
    const code = typeof one.rawValue === "string" ? one.rawValue.trim() : "";
    if (code.length >= 1 && code.length <= 48 && codePattern.test(code)) return code;
  }
  return null;
}

/**
 * @param {string} text
 * @returns {string}
 */
function squeeze(text) {
  return text.trim().replace(/ {2,}/g, " ");
}

/**
 * @param {PartInputs} inputs
 * @param {boolean} adding
 * @returns {{ body: Record<string, unknown> } | { problem: string }}
 */
export function partBody(inputs, adding) {
  const name = squeeze(inputs.name);
  if (name === "" || name.length > 40 || !namePattern.test(name)) return { problem: "The name needs 1 to 40 plain letters, digits, spaces or . , : + & ( ) ' / _ -." };
  const code = inputs.code.trim();
  if (code !== "" && (code.length > 48 || !codePattern.test(code))) return { problem: "The code can have letters, digits and . _ / : + - only, with no spaces." };
  const count = inputs.count.trim() === "" ? 0 : Number(inputs.count);
  if (!Number.isSafeInteger(count) || count < 0 || count > 99_999) return { problem: "How many must be a whole number from 0 to 99999." };
  const want = inputs.want.trim() === "" ? null : Number(inputs.want);
  if (want !== null && (!Number.isSafeInteger(want) || want < 1 || want > 99_999)) return { problem: "Keep at least must be a whole number from 1 to 99999, or left empty." };
  const place = squeeze(inputs.place);
  if (place !== "" && (place.length > 20 || !placePattern.test(place))) return { problem: "Where it's kept can be up to 20 letters, digits, spaces or . : / _ -." };
  const words = squeeze(inputs.words);
  if (words !== "" && (words.length > 100 || !wordsPattern.test(words))) return { problem: "Deal words can be letters, digits, spaces and . + / - only." };
  const most = inputs.most.trim() === "" ? null : Number(inputs.most);
  if (most !== null && (!Number.isFinite(most) || most <= 0 || most > 100_000 || Math.abs(most * 100 - Math.round(most * 100)) >= 1e-6)) return { problem: "Top price must be an amount in pounds, like 2.50." };
  if (most !== null && words === "") return { problem: "A top price needs deal words too." };
  /** @type {Record<string, unknown>} */
  const body = { name, count, want, place: place === "" ? null : place, deal: words === "" ? null : { words, most } };
  if (code !== "") body.code = code;
  else if (!adding) body.code = null;
  return { body };
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
export function errorText(reply, status) {
  return isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${status}`;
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
 * @param {string} id
 * @returns {HTMLInputElement}
 */
function input(id) {
  return /** @type {HTMLInputElement} */ (part(id));
}

export const partsFirst = 12;
/** @type {ReturnType<typeof createSeeAll> | null} */
let seeAll = null;
/** @type {string | null} */
let addedId = null;
/** @type {PartsView | null} */
let shownView = null;
/** @type {string | null} */
let editing = null;
let openedCount = "";
let saving = false;
const formKey = createFormKey();
const typed = createHalfTyped(() => ["parts-name", "parts-form-code", "parts-count", "parts-want", "parts-place", "parts-words", "parts-most"].map(input));
/** @type {{ tap: string, key: string }[]} */
let unanswered = [];
/** @type {Promise<unknown>} */
let counting = Promise.resolve();
/** @type {MediaStream | null} */
let stream = null;
/** @type {number | null} */
let scanTimer = null;
let starting = false;
let loadFailed = false;

/**
 * @param {string} text
 */
function say(text) {
  part(editSheet().open ? "parts-form-status" : "parts-status").textContent = text;
}

/**
 * @returns {HTMLDialogElement}
 */
function editSheet() {
  return /** @type {HTMLDialogElement} */ (part("parts-sheet"));
}

/**
 * @param {string} path
 * @param {string} method
 * @param {unknown} [body]
 * @param {string} [key]
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ status: number, reply: unknown, before: typeof unanswered }>}
 */
async function ask(path, method, body, key, signal) {
  const before = unanswered;
  /** @type {RequestInit} */
  const init = body === undefined ? { method, signal } : { method, headers: { "Content-Type": "application/json", ...(key === undefined ? {} : { [saveKeyHeader]: key }) }, body: JSON.stringify(body), signal };
  const response = await fetch(`/api/parts${path}`, init);
  /** @type {unknown} */
  const reply = await response.json().catch(() => null);
  return { status: response.status, reply, before };
}

function draw() {
  if (shownView === null) return;
  part("parts-summary").textContent = summaryText(shownView);
  for (const id of ["parts-filter-label", "parts-filter"]) part(id).hidden = shownView.parts.length === 0;
  const fits = filtered(shownView.parts, input("parts-filter").value);
  const items = (seeAll === null ? fits : seeAll.shown(fits, (one) => one.missing || one.id === addedId)).map((one) => {
    const item = document.createElement("li");
    item.className = one.missing ? "parts-item parts-missing" : "parts-item";
    const words = document.createElement("div");
    words.className = "parts-words";
    const name = document.createElement("span");
    name.className = "parts-name";
    name.textContent = one.name;
    const detail = document.createElement("span");
    detail.className = "parts-detail";
    detail.textContent = partDetail(one, savedSize(one.name)?.says);
    words.append(name, detail);
    const buttons = document.createElement("div");
    buttons.className = "parts-buttons";
    for (const [label, by] of /** @type {const} */ ([["−", -1], ["+", 1]])) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.setAttribute("aria-label", `${by > 0 ? "One more" : "One fewer"} ${one.name}`);
      button.disabled = by < 0 && one.count === 0;
      button.addEventListener("click", () => countPart(one.id, by));
      buttons.append(button);
    }
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "Edit";
    edit.addEventListener("click", () => openForm(one, one.code ?? ""));
    buttons.append(edit);
    item.append(words, buttons);
    return item;
  });
  part("parts-none").textContent = shownView.parts.length > 0 && items.length === 0 ? noneFitsWords : "";
  part("parts-list").replaceChildren(...items);
}

/**
 * @param {unknown} reply
 * @param {typeof unanswered} before
 */
function takeView(reply, before) {
  if (isPartsView(reply)) {
    const left = unanswered.filter((one) => !before.includes(one));
    if (left.length < unanswered.length) part("parts-status").textContent = "";
    unanswered = left;
    shownView = reply;
    takeSizes(reply);
    draw();
  }
}

/**
 * @param {string} problem
 */
function notRead(problem) {
  if (shownView === null) part("parts-summary").textContent = unreadWords;
  sayLoad(part("parts-status"), problem);
  loadFailed = true;
  return false;
}

export async function loadParts() {
  try {
    const { status, reply, before } = await ask("", "GET");
    const problem = status !== 200 ? `Couldn't load the parts drawer: ${errorText(reply, status)}.` : isPartsView(reply) ? null : "Couldn't read the API's reply.";
    if (problem !== null) return notRead(problem);
    clearLoad(part("parts-status"));
    loadFailed = false;
    takeView(reply, before);
    return true;
  } catch {
    return notRead("Couldn't reach the API.");
  }
}

/**
 * @param {string} id
 * @param {number} by
 */
function countPart(id, by) {
  const tap = `${id} ${by}`;
  const lost = unanswered.find((one) => one.tap === tap) ?? { tap, key: newSaveKey() };
  unanswered = unanswered.filter((one) => one !== lost);
  counting = counting.then(async () => {
    try {
      const { status, reply, before } = await ask(`/${id}/count`, "POST", { by }, lost.key, within(countWaitMs));
      if (status === 200) {
        if (isObject(reply)) takeView(reply.view, before);
        return say("");
      }
      say(`Couldn't change the count: ${errorText(reply, status)}.`);
    } catch {
      say("Couldn't reach the API.");
    }
    unanswered = [...unanswered, { ...lost }];
  });
}

/**
 * @param {Part | null} existing
 * @param {string} code
 */
function openForm(existing, code) {
  editing = existing === null ? null : existing.id;
  formKey.closed();
  part("parts-form-title").textContent = existing === null ? "New part" : `Edit ${existing.name}`;
  part("parts-remove").hidden = existing === null;
  part("parts-size-go").hidden = existing === null || !sizesShown();
  part("parts-size-go").textContent = existing === null || savedSize(existing.name) === null ? "Add its size" : `Its size: ${savedSize(existing.name)?.says}`;
  part("parts-save").textContent = existing === null ? "Add to the drawer" : "Save";
  input("parts-name").value = existing?.name ?? "";
  input("parts-form-code").value = code;
  openedCount = String(existing?.count ?? 1);
  input("parts-count").value = openedCount;
  input("parts-want").value = existing?.want === null || existing === null ? "" : String(existing.want);
  input("parts-place").value = existing?.place ?? "";
  input("parts-words").value = existing?.deal?.words ?? "";
  input("parts-most").value = existing?.deal?.most === null || existing?.deal === undefined || existing.deal === null ? "" : String(existing.deal.most);
  part("parts-form-status").textContent = typed.opened(existing?.id ?? `new ${code}`) ? halfTypedWords : "";
  sheets?.open(editSheet());
  input("parts-name").focus();
}

const away = () => part("parts-card").closest("[hidden]") !== null;

function closeForm() {
  editing = null;
  editSheet().close();
}

/**
 * @param {string} code
 */
async function lookUp(code) {
  const tidy = code.trim();
  if (tidy === "" || tidy.length > 48 || !codePattern.test(tidy)) return say("That code can't be used: letters, digits and . _ / : + - only.");
  try {
    const { status, reply } = await ask("/lookup", "POST", { code: tidy });
    if (status !== 200 || !isObject(reply)) return say(`Couldn't look it up: ${errorText(reply, status)}.`);
    if (isPart(reply.part)) {
      if (editSheet().open) return say(`${tidy} is in the drawer already: ${reply.part.name}.`);
      input("parts-filter").value = reply.part.name;
      draw();
      return say(`Found: ${reply.part.name} (${partDetail(reply.part)}).`);
    }
    if (away()) return say("Not in the drawer yet. Look it up again to add it.");
    if (editSheet().open) return say(`${tidy} isn't in the drawer yet. Look it up again to add it.`);
    openForm(null, tidy);
    say("Not in the drawer yet: give it a name to add it.");
  } catch {
    say("Couldn't reach the API.");
  }
}

/**
 * @param {import("./half-typed.js").Sent} sent
 * @param {string} words
 */
function notSaved(sent, words) {
  if (typed.still(sent)) part("parts-form-status").textContent = words;
  else part("parts-status").textContent = `${words} ${openAgainWords}`;
}

/**
 * @param {import("./half-typed.js").Sent} sent
 * @param {string} words
 * @param {boolean} [added]
 */
function done(sent, words, added = false) {
  const here = typed.still(sent);
  typed.saved(sent);
  if (here) closeForm();
  else if (added && typed.reopened(sent)) part("parts-form-status").textContent = stillTypingWords;
  part("parts-status").textContent = words;
}

async function save() {
  if (saving) return;
  const inputs = { name: input("parts-name").value, code: input("parts-form-code").value, count: input("parts-count").value, want: input("parts-want").value, place: input("parts-place").value, words: input("parts-words").value, most: input("parts-most").value };
  const made = partBody(inputs, editing === null);
  if ("problem" in made) return say(made.problem);
  const sent = typed.sending();
  const adding = editing === null;
  const id = editing;
  if (!adding && inputs.count.trim() === openedCount) delete made.body.count;
  saving = true;
  try {
    await counting;
    const { status, reply, before } = adding ? await ask("", "POST", made.body, formKey.keyFor(JSON.stringify(made.body)), within(saveWaitMs)) : await ask(`/${id}`, "PATCH", made.body, undefined, within(saveWaitMs));
    if (status !== 200 && status !== 201) return notSaved(sent, `Couldn't save it: ${errorText(reply, status)}.`);
    if (adding) formKey.answered();
    if (adding && isObject(reply) && isPart(reply.part)) {
      addedId = reply.part.id;
      if (filtered([reply.part], input("parts-filter").value).length === 0) input("parts-filter").value = "";
    }
    if (isObject(reply)) takeView(reply.view, before);
    done(sent, status === 201 ? "Added to the drawer." : "Saved.", adding);
  } catch {
    notSaved(sent, "Couldn't reach the API.");
  } finally {
    saving = false;
  }
}

async function removePart() {
  const id = editing;
  if (id === null || !confirm("Take this part out of the drawer's list?")) return;
  const sent = typed.sending();
  const tell = (/** @type {string} */ words) => void (part(typed.still(sent) ? "parts-form-status" : "parts-status").textContent = words);
  try {
    const { status, reply, before } = await ask(`/${id}`, "DELETE", undefined, undefined, within(saveWaitMs));
    if (status !== 200) return tell(`Couldn't remove it: ${errorText(reply, status)}.`);
    if (isObject(reply)) takeView(reply.view, before);
    done(sent, "Removed.");
  } catch {
    tell("Couldn't reach the API.");
  }
}

/**
 * @returns {DetectorMaker | null}
 */
function detectorMaker() {
  const maker = Reflect.get(window, "BarcodeDetector");
  return typeof maker === "function" ? /** @type {DetectorMaker} */ (maker) : null;
}

const pointing = "Point the camera at the barcode.";

export function stopScan() {
  if (stream === null) return;
  if (part("parts-status").textContent === pointing) say("");
  if (scanTimer !== null) clearInterval(scanTimer);
  scanTimer = null;
  for (const track of stream.getTracks()) track.stop();
  stream = null;
  const video = /** @type {HTMLVideoElement} */ (part("parts-camera"));
  video.srcObject = null;
  video.hidden = true;
  part("parts-stop").hidden = true;
  part("parts-scan").hidden = detectorMaker() === null;
}

async function startScan() {
  const Maker = detectorMaker();
  if (Maker === null || stream !== null || starting) return;
  const video = /** @type {HTMLVideoElement} */ (part("parts-camera"));
  starting = true;
  try {
    const supported = await Maker.getSupportedFormats();
    const formats = scanFormats.filter((one) => supported.includes(one));
    if (formats.length === 0) return say("This phone's browser can't read barcodes: type the code instead.");
    const detector = new Maker({ formats });
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    if (away()) return stopScan();
    video.srcObject = stream;
    video.hidden = false;
    part("parts-scan").hidden = true;
    part("parts-stop").hidden = false;
    await video.play();
    say(pointing);
    let busy = false;
    scanTimer = window.setInterval(() => {
      if (busy) return;
      busy = true;
      detector
        .detect(video)
        .then((found) => {
          const code = pickCode(found);
          if (code === null) return;
          stopScan();
          input("parts-code").value = code;
          void lookUp(code);
        })
        .catch(() => undefined)
        .finally(() => {
          busy = false;
        });
    }, 300);
  } catch {
    stopScan();
    say("Couldn't use the camera: type the code instead.");
  } finally {
    starting = false;
  }
}

/** @type {Sheets | null} */
let sheets = null;

/**
 * @param {boolean} on
 * @param {Sheets} sheetsOnPage
 */
export function showParts(on, sheetsOnPage) {
  part("parts-card").hidden = !on;
  if (!on) {
    if (stream !== null) stopScan();
    return;
  }
  part("parts-scan").hidden = detectorMaker() === null || stream !== null;
  if (sheets !== null) return;
  sheets = sheetsOnPage;
  seeAll = createSeeAll(part("parts-all"), { most: partsFirst, all: (total) => `See all ${total}`, redraw: draw });
  part("parts-scan").addEventListener("click", () => void startScan());
  part("parts-stop").addEventListener("click", () => stopScan());
  part("parts-find").addEventListener("submit", (event) => {
    event.preventDefault();
    void lookUp(input("parts-code").value);
  });
  part("parts-new").addEventListener("click", () => openForm(null, ""));
  part("parts-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void save();
  });
  part("parts-remove").addEventListener("click", () => void removePart());
  part("parts-size-go").addEventListener("click", () => {
    const name = shownView?.parts.find((one) => one.id === editing)?.name;
    closeForm();
    if (name !== undefined) typeSize(name);
  });
  startSizes(draw);
  editSheet().addEventListener("close", () => {
    if (editSheet().open) return;
    typed.shut();
    editing = null;
  });
  input("parts-filter").addEventListener("input", () => {
    if (stream === null && !loadFailed) part("parts-status").textContent = "";
    draw();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && stream !== null) stopScan();
  });
}
