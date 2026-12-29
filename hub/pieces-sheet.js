// @ts-check
import { createHalfTyped, halfTypedWords } from "./half-typed.js";
import { sheetSwapMs } from "./modellib-card.js";

export const shotsHook = "hubPiecesShots";
export const otherStepWords = "What you'd typed in the other step is still there, under its Change button. It isn't saved yet.";
export const movedWords = "Moved. What you'd typed in that step is still there, under its Change button. It isn't saved yet.";
export const onePieceWords = "This one's a single piece, so there's nothing to put together.";
export const joinedWords = "This file has one thing on its plate, made of these parts. If it came off the printer already joined, there's nothing to do.";
export const roughWords = "The drawing shows roughly where each piece goes, because the file only has them as they're printed.";
export const askingWords = "Drawing the pieces, then Claude looks at them. It takes a minute or so.";
export const writtenWords = "Claude wrote these from the pieces' shapes. Check them against the real pieces, and tap Change to put one right.";
export const unsureWords = "Claude wasn't sure about these, so check each one against the real pieces. Tap Change to put one right.";
export const replaceWords = "Tap again: this replaces the steps you have";
export const noStepsWords = "No steps yet. Claude can write them from a drawing of each piece, or you can.";
export const askWords = "Ask Claude for the steps";
export const againWords = "Ask Claude again";
export const offWords = "Claude writing the steps is switched off on the server, with the photo check. You can write them yourself.";
export const usedUpWords = "Today's pictures for Claude are used up. You can still write the steps yourself.";
export const stillWritingWords = "Claude's still writing the steps. Wait for those, then try that again.";
export const noAnswerWords = "Nothing came back in time. Close this and open it again.";
export const gettingWords = "Getting the drawing ready\u2026";
export const notLoadedWords = "The 3D drawing couldn't be loaded.";
export const onWallWords = "On the wall. Say next step, or go back.";
export const cantTakeApart = 422;
export const lookAgainMs = 2_000;
export const saidForMs = 6_000;
export const lookAgainMost = 180;
export const makersMost = 6000;
export const sayMost = 260;
export const doneMost = 140;
export const mostSteps = 40;

/** @type {[string, string][]} */
export const whereChoices = [
  ["start", "On its own, to start with"],
  ["above", "On top of"],
  ["below", "Under"],
  ["inside", "Inside"],
  ["left", "To the left of"],
  ["right", "To the right of"],
  ["front", "In front of"],
  ["back", "Behind"],
];
/** @type {[string, string][]} */
export const wayChoices = [
  ["as-printed", "The way up it was printed"],
  ["upside-down", "Upside down"],
  ["on-its-side", "On its side"],
  ["stood-up", "Stood up on its end"],
];
/** @type {[string, string][]} */
export const holdChoices = [
  ["push", "It pushes in"],
  ["clip", "It clips on"],
  ["slide", "It slides on"],
  ["screw", "Screws"],
  ["glue", "Glue"],
  ["rest", "Nothing, it just sits there"],
];

/**
 * @typedef {{ id: string, name: string, size: number[], look: string }} Piece
 * @typedef {{ say: string, done: string, pieces: string[], on: string | null, where: string, way: string, holds: string }} Step
 * @typedef {Step & { how: string }} ShownStep
 * @typedef {{ id: string, title: string, places: "real" | "rough", joined: boolean, tooMany: number | null, pieces: Piece[], steps: ShownStep[] | null, by: "claude" | "hand" | null, edited: boolean, sure: string | null, left: string[], open: number | null, claude: { on: boolean, working: boolean, failed: string | null, today: number, most: number } }} PiecesReply
 * @typedef {{ open(sheet: HTMLDialogElement, from?: HTMLElement | null): void }} Sheets
 * @typedef {{ id: string, title: string, colour?: string | null }} Model
 * @typedef {{ show(step: number, how: string): void, close(): void }} Shower
 */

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
 */
function isWords(value, most) {
  return typeof value === "string" && value.trim() !== "" && [...value].length <= most;
}

/**
 * @param {unknown} value
 * @param {string[]} ids
 * @returns {value is ShownStep}
 */
function isStep(value, ids) {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "done,holds,how,on,pieces,say,way,where") return false;
  if (!isWords(value.say, sayMost) || !isWords(value.done, doneMost) || typeof value.how !== "string") return false;
  if (!Array.isArray(value.pieces) || !value.pieces.every((one) => ids.includes(one)) || !(value.on === null || ids.includes(/** @type {string} */ (value.on)))) return false;
  return whereChoices.some(([key]) => key === value.where) && wayChoices.some(([key]) => key === value.way) && holdChoices.some(([key]) => key === value.holds);
}

/**
 * @param {unknown} value
 * @returns {value is PiecesReply}
 */
export function isPiecesReply(value) {
  if (!isObject(value) || typeof value.id !== "string" || !/^[0-9a-f]{8}$/.test(value.id) || !isWords(value.title, 80) || (value.places !== "real" && value.places !== "rough") || typeof value.joined !== "boolean") return false;
  if (!Array.isArray(value.pieces) || value.pieces.length < 1 || value.pieces.length > 40) return false;
  if (!value.pieces.every((one) => isObject(one) && typeof one.id === "string" && /^p[1-9]\d?$/.test(one.id) && isWords(one.name, 80) && typeof one.look === "string" && Array.isArray(one.size) && one.size.length === 3)) return false;
  const ids = value.pieces.map((one) => one.id);
  if (!(value.tooMany === null || Number.isInteger(value.tooMany)) || !(value.open === null || Number.isInteger(value.open)) || !(value.by === null || value.by === "claude" || value.by === "hand") || !Array.isArray(value.left) || !value.left.every((one) => ids.includes(one))) return false;
  if (!(value.steps === null || (Array.isArray(value.steps) && value.steps.length >= 1 && value.steps.length <= mostSteps && value.steps.every((one) => isStep(one, ids))))) return false;
  const claude = value.claude;
  return isObject(claude) && typeof claude.on === "boolean" && typeof claude.working === "boolean" && (claude.failed === null || typeof claude.failed === "string") && typeof claude.today === "number" && typeof claude.most === "number";
}

/**
 * @param {number} count
 * @returns {string}
 */
export function tooManyWords(count) {
  return `This one comes in ${count} pieces, and the hub walks through 40 at most.`;
}

/**
 * @param {PiecesReply} model
 * @returns {string}
 */
export function whoWrote(model) {
  if (model.steps === null || model.by !== "claude") return "";
  return model.sure === "low" ? unsureWords : writtenWords;
}

/**
 * @param {PiecesReply} model
 * @returns {string}
 */
export function leftWords(model) {
  const names = model.left.map((id) => model.pieces.find((piece) => piece.id === id)?.name ?? id);
  if (model.steps === null || names.length === 0) return "";
  return `Not in any step yet: ${names.join(", ")}.`;
}

/**
 * @param {PiecesReply} model
 * @returns {string}
 */
export function cutWords(model) {
  const cut = model.by !== "claude" ? [] : (model.steps ?? []).flatMap((step, index) => (step.say.endsWith("\u2026") || step.done.endsWith("\u2026") ? [index + 1] : []));
  if (cut.length === 0) return "";
  if (cut.length === 1) return `Step ${cut[0]} was too long to keep whole, so it stops at the three dots. Tap Change to finish it.`;
  return `Steps ${cut.slice(0, -1).join(", ")} and ${cut[cut.length - 1]} were too long to keep whole, so they stop at the three dots. Tap Change to finish them.`;
}

/**
 * @param {readonly Step[]} steps
 * @param {number} index
 * @param {number} by
 * @returns {Step[]}
 */
export function movedStep(steps, index, by) {
  const to = index + by;
  if (to < 0 || to >= steps.length) return [...steps];
  const next = [...steps];
  const [step] = next.splice(index, 1);
  next.splice(to, 0, step);
  return next;
}

/**
 * @param {ShownStep | Step} step
 * @returns {Step}
 */
export function bareStep(step) {
  return { say: step.say, done: step.done, pieces: [...step.pieces], on: step.on, where: step.where, way: step.way, holds: step.holds };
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
 * @param {string} tag
 * @param {string} name
 * @param {...(HTMLElement | string)} inside
 * @returns {HTMLElement}
 */
function made(tag, name, ...inside) {
  const one = document.createElement(tag);
  if (name !== "") one.className = name;
  one.append(...inside);
  return one;
}

/**
 * @param {string} words
 * @param {string} name
 * @param {() => unknown} tapped
 * @returns {HTMLButtonElement}
 */
function button(words, name, tapped) {
  const one = /** @type {HTMLButtonElement} */ (made("button", name, words));
  one.type = "button";
  one.addEventListener("click", () => void tapped());
  return one;
}

/**
 * @returns {Promise<any>}
 */
function loadShots() {
  const given = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (globalThis))[shotsHook];
  return typeof given === "function" ? given() : import("./dist/pieces-shots.js");
}

/**
 * @returns {"slide" | "still"}
 */
function slides() {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "still" : "slide";
}

/** @type {Sheets | null} */
let sheets = null;
/** @type {PiecesReply | null} */
let now = null;
/** @type {string | null} */
let wanted = null;
/** @type {string | null} */
let colour = null;
let editing = -1;
/** @type {import("./half-typed.js").Field[]} */
let formFields = [];
const typed = createHalfTyped(() => formFields);
const typedMakers = createHalfTyped(() => [/** @type {HTMLTextAreaElement} */ (part("pieces-words"))]);
let picked = 1;
let sureAsk = false;
let busy = false;
/** @type {string | null} */
let asking = null;
let looking = 0;
/** @type {Promise<unknown>} */
let saving = Promise.resolve();
/** @type {((pieces: readonly Piece[]) => void) | null} */
let relabel = null;
/** @type {{ id: string, shower: Shower } | null} */
let drawing = null;
let drawn = 0;
/** @type {ReturnType<typeof setTimeout> | null} */
let saying = null;

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
function errorText(reply, status) {
  return `${(isObject(reply) && typeof reply.error === "string" ? reply.error : `The API replied ${status}`).replace(/\.$/, "")}.`;
}

/**
 * @param {string} path
 * @param {RequestInit} [ask]
 * @returns {Promise<{ model: PiecesReply | null, reply: unknown, status: number, says: string }>}
 */
async function send(path, ask) {
  try {
    const response = await fetch(path, { cache: "no-store", ...ask });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) return { model: null, reply, status: response.status, says: errorText(reply, response.status) };
    return { model: isPiecesReply(reply) ? reply : null, reply, status: response.status, says: isPiecesReply(reply) ? "" : "The hub's reply couldn't be read." };
  } catch {
    return { model: null, reply: null, status: 0, says: "The hub couldn't be reached." };
  }
}

/**
 * @param {string} words
 * @param {boolean} [passing]
 */
function say(words, passing = false) {
  if (saying !== null) clearTimeout(saying);
  saying = passing ? setTimeout(() => say(""), saidForMs) : null;
  part("pieces-status").textContent = words;
}

/**
 * @param {ScrollLogicalPosition} block
 */
function bring(block) {
  part("pieces-steps").children[picked - 1]?.scrollIntoView?.({ block });
}

function stopDrawing() {
  drawn += 1;
  drawing?.shower.close();
  drawing = null;
  part("pieces-canvas").hidden = true;
  line("pieces-note", "");
}

/**
 * @param {number} step
 */
async function drawStep(step) {
  const model = now;
  if (model === null || model.steps === null) return;
  picked = Math.min(Math.max(1, step), model.steps.length);
  if (drawing?.id === model.id) return drawing.shower.show(picked, slides());
  const canvas = /** @type {HTMLCanvasElement} */ (part("pieces-canvas"));
  if (!canvas.hidden) return;
  const turn = drawn;
  canvas.hidden = false;
  line("pieces-note", gettingWords);
  line("pieces-rough", model.places === "rough" ? roughWords : "");
  try {
    const { openShower } = await loadShots();
    if (turn !== drawn) return;
    const opened = await openShower(canvas, model.id, { colour });
    if (turn !== drawn) return "failed" in opened ? undefined : opened.close();
    if ("failed" in opened) return noDrawing(opened.says);
    line("pieces-note", "");
    drawing = { id: model.id, shower: opened };
    opened.show(picked, slides());
  } catch {
    if (turn === drawn) noDrawing(notLoadedWords);
  }
}

/**
 * @param {string} words
 */
function noDrawing(words) {
  part("pieces-canvas").hidden = true;
  line("pieces-rough", "");
  line("pieces-note", words);
}

/**
 * @param {[string, string][]} choices
 * @param {string} value
 * @returns {HTMLSelectElement}
 */
function chooser(choices, value) {
  const select = /** @type {HTMLSelectElement} */ (document.createElement("select"));
  for (const [key, words] of choices) {
    const option = /** @type {HTMLOptionElement} */ (document.createElement("option"));
    option.value = key;
    option.textContent = words;
    select.append(option);
  }
  select.value = value;
  return select;
}

/**
 * @param {string} words
 * @param {HTMLElement} field
 * @returns {HTMLElement}
 */
function labelled(words, field) {
  return made("label", "pieces-field", made("span", "", words), field);
}

/**
 * @param {readonly Step[] | null} steps
 * @param {{ piece: string, name: string } | null} [called]
 * @returns {Promise<PiecesReply | null>}
 */
function put(steps, called = null) {
  const id = now?.id;
  if (busy || now?.claude.working === true) {
    say(stillWritingWords);
    return Promise.resolve(null);
  }
  const next = saving.then(async () => {
    const model = now;
    const list = steps ?? model?.steps ?? null;
    if (model === null || model.id !== id || list === null) return null;
    const names = model.pieces.map((piece) => ({ piece: piece.id, name: piece.id === called?.piece ? called.name : piece.name }));
    const sent = await send(`/api/pieces/${model.id}/steps`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ steps: list.map(bareStep), names }) });
    if (sent.model === null) say(`Couldn't save that. ${sent.says}`);
    if (sent.model === null || wanted !== model.id) return null;
    now = sent.model;
    return sent.model;
  });
  saving = next.catch(() => null);
  return next;
}

/**
 * @param {string} id
 * @param {HTMLInputElement} field
 */
async function saveName(id, field) {
  /** @param {PiecesReply | null} model */
  const nameIn = (model) => model?.pieces.find((piece) => piece.id === id)?.name ?? "";
  if (field.value.trim() === "") return void (field.value = nameIn(now));
  const model = await put(null, { piece: id, name: field.value });
  if (model === null) return;
  field.value = nameIn(model);
  field.setAttribute("aria-label", `What to call ${field.value}`);
  const rows = [...part("pieces-steps").children];
  (model.steps ?? []).forEach((step, index) => {
    const how = rows[index]?.querySelectorAll(".pieces-how")[0];
    if (how !== undefined) how.textContent = step.how;
  });
  relabel?.(model.pieces);
  line("pieces-left", leftWords(model));
  part("pieces-names").textContent = model.pieces.map((piece) => piece.name).join(", ");
  say("Name saved.", true);
}

/**
 * @param {readonly Step[]} steps
 * @param {import("./half-typed.js").Sent | null} [sent]
 * @returns {Promise<boolean>}
 */
async function saveSteps(steps, sent = null) {
  if ((await put(steps)) === null) return false;
  if (sent !== null) typed.saved(sent);
  editing = -1;
  say("Saved.", true);
  stopDrawing();
  showAll();
  void drawStep(picked);
  bring("nearest");
  return true;
}

/**
 * @param {ShownStep} step
 * @param {number} index
 * @param {PiecesReply} model
 * @returns {HTMLElement}
 */
function stepForm(step, index, model) {
  const words = /** @type {HTMLTextAreaElement} */ (document.createElement("textarea"));
  words.maxLength = sayMost;
  words.rows = 3;
  words.value = step.say;
  const done = /** @type {HTMLTextAreaElement} */ (document.createElement("textarea"));
  done.maxLength = doneMost;
  done.rows = 2;
  done.value = step.done;
  const boxes = model.pieces.map((piece) => {
    const box = /** @type {HTMLInputElement} */ (document.createElement("input"));
    box.type = "checkbox";
    box.value = piece.id;
    box.checked = step.pieces.includes(piece.id);
    const called = made("span", "", piece.name);
    return { box, called, row: made("label", "pieces-tick", box, called) };
  });
  words.dataset.typed = "say";
  done.dataset.typed = "done";
  const where = chooser(whereChoices, step.where);
  const on = chooser([["", "What's done so far"], .../** @type {[string, string][]} */ (model.pieces.map((piece) => [piece.id, piece.name]))], step.on ?? "");
  const way = chooser(wayChoices, step.way);
  const holds = chooser(holdChoices, step.holds);
  for (const [name, one] of /** @type {const} */ ([["where", where], ["on", on], ["way", way], ["holds", holds]])) one.dataset.typed = name;
  const onField = labelled("Which piece is that?", on);
  relabel = (pieces) => {
    for (const piece of pieces) {
      for (const one of boxes) if (one.box.value === piece.id) one.called.textContent = piece.name;
      for (const option of on.children) if (/** @type {HTMLOptionElement} */ (option).value === piece.id) option.textContent = piece.name;
    }
  };
  const tidy = () => void (onField.hidden = where.value === "start");
  where.addEventListener("change", tidy);
  const key = `${model.id} ${JSON.stringify([step.say, step.done, step.pieces])}`;
  formFields = [words, done, ...boxes.map((one) => one.box), where, on, way, holds];
  if (typed.opened(key)) say(halfTypedWords);
  tidy();
  const steps = /** @type {ShownStep[]} */ (model.steps);
  const ticks = made("fieldset", "pieces-ticks", made("legend", "", "Which pieces go on in this step?"), ...boxes.map((one) => one.row));
  const save = button("Save this step", "modellib-button", () => {
    const chosen = boxes.filter((one) => one.box.checked).map((one) => one.box.value);
    if (words.value.trim() === "" || done.value.trim() === "") return say("Say what to do, and what it looks like when it's done.");
    if (chosen.length > 12) return say("A step takes 12 pieces at most.");
    const next = { say: words.value, done: done.value, pieces: chosen, on: where.value === "start" || on.value === "" || chosen.includes(on.value) ? null : on.value, where: where.value, way: way.value, holds: holds.value };
    picked = index + 1;
    return saveSteps(steps.map((one, at) => (at === index ? next : one)), typed.sending());
  });
  const move = async (/** @type {-1 | 1} */ by) => {
    const left = typed.changed();
    picked = index + 1 + by;
    if ((await saveSteps(movedStep(steps, index, by))) && left) say(movedWords);
  };
  const up = button("Move it earlier", "plain", () => move(-1));
  up.disabled = index === 0;
  const down = button("Move it later", "plain", () => move(1));
  down.disabled = index === steps.length - 1;
  const remove = button("Take this step out", "plain", () => (steps.length === 1 ? removeAll() : saveSteps(steps.filter((_, at) => at !== index))));
  const cancel = button("Cancel", "plain", () => {
    typed.forget(key);
    editing = -1;
    showSteps();
  });
  return made("div", "pieces-form", labelled("What to do", words), labelled("Done when", done), ticks, labelled("Where does it go?", where), onField, labelled("Which way up?", way), labelled("What holds it?", holds), made("div", "shared-buttons", save, cancel, up, down, remove));
}

async function removeAll() {
  const model = now;
  if (model === null) return;
  const sent = await send(`/api/pieces/${model.id}/steps`, { method: "DELETE" });
  if (wanted !== model.id) return;
  if (sent.status < 200 || sent.status > 299) return say(`Couldn't take that out. ${sent.says}`);
  editing = -1;
  stopDrawing();
  await loadPieces(model.id);
}

function showSteps() {
  typed.shut();
  relabel = null;
  const model = now;
  const steps = model?.steps ?? [];
  part("pieces-steps").replaceChildren(
    ...steps.map((step, index) => {
      const shown = model;
      if (editing === index && shown !== null) return made("li", "pieces-step pieces-editing", made("span", "pieces-number", String(index + 1)), stepForm(step, index, shown));
      const see = button("", "pieces-see", () => {
        mark(index + 1);
        bring("nearest");
        part("pieces-canvas").scrollIntoView?.({ block: "nearest" });
        return drawStep(index + 1);
      });
      see.setAttribute("aria-label", `Show step ${index + 1}. ${step.say} Done when: ${step.done}`);
      see.append(made("span", "pieces-say", step.say), made("span", "pieces-done", `Done when: ${step.done}`), ...(step.how === "" ? [] : [made("span", "pieces-how", step.how)]));
      const change = button("Change", "plain pieces-change", () => {
        const left = typed.changed();
        editing = index;
        say(left ? otherStepWords : "");
        showSteps();
      });
      change.setAttribute("aria-label", `Change step ${index + 1}`);
      const row = made("li", `pieces-step${index + 1 === picked ? " pieces-picked" : ""}`, made("span", "pieces-number", String(index + 1)), see, change);
      return row;
    }),
  );
}

/**
 * @param {number} step
 */
function mark(step) {
  picked = step;
  [...part("pieces-steps").querySelectorAll(".pieces-step")].forEach((row, index) => row.classList.toggle("pieces-picked", index + 1 === step));
}

/**
 * @param {string} id
 * @param {string} words
 */
function line(id, words) {
  const element = part(id);
  element.textContent = words;
  element.hidden = words === "";
}

/**
 * @param {PiecesReply} model
 */
function showAsk(model) {
  const room = model.claude.today < model.claude.most;
  line("pieces-off", !model.claude.on ? offWords : !room ? usedUpWords : model.steps === null && !busy && !model.claude.working ? noStepsWords : "");
  const ask = /** @type {HTMLButtonElement} */ (part("pieces-ask"));
  sureAsk = false;
  ask.hidden = !model.claude.on;
  ask.disabled = busy || model.claude.working || !room;
  ask.textContent = model.steps === null ? askWords : againWords;
  ask.classList.toggle("primary", model.steps === null);
  /** @type {HTMLButtonElement} */ (part("pieces-by-hand")).disabled = busy || model.claude.working;
  if (model.claude.working) say(askingWords);
  else if (model.claude.failed !== null) say(`${model.claude.failed}.`);
}

function showAll() {
  const model = now;
  if (model === null) return;
  const several = model.pieces.length > 1;
  const steps = model.steps;
  line("pieces-about", model.tooMany !== null ? tooManyWords(model.tooMany) : several ? `${model.pieces.length} pieces.` : onePieceWords);
  line("pieces-joined", model.joined ? joinedWords : "");
  part("pieces-list").replaceChildren(
    ...model.pieces.map((piece) => {
      const row = made("li", "pieces-row");
      if (steps === null) row.append(made("span", "pieces-name", piece.name));
      else {
        const name = /** @type {HTMLInputElement} */ (document.createElement("input"));
        name.type = "text";
        name.maxLength = 40;
        name.value = piece.name;
        name.setAttribute("aria-label", `What to call ${piece.name}`);
        name.addEventListener("change", () => void saveName(piece.id, name));
        row.append(name);
      }
      row.append(made("span", "pieces-size", piece.look));
      return row;
    }),
  );
  part("pieces-fold").hidden = !several;
  part("pieces-writing").hidden = !several;
  part("pieces-made").hidden = steps === null;
  line("pieces-who", [whoWrote(model), cutWords(model)].filter((words) => words !== "").join(" "));
  line("pieces-left", leftWords(model));
  part("pieces-names").textContent = model.pieces.map((piece) => piece.name).join(", ");
  part("pieces-makers").hidden = !model.claude.on;
  part("pieces-by-hand").hidden = steps !== null;
  /** @type {HTMLAnchorElement} */ (part("pieces-build")).href = `benchcam.html?from=app#model=${model.id}`;
  showAsk(model);
  showSteps();
}

/**
 * @param {string} id
 * @returns {Promise<PiecesReply | null>}
 */
async function loadPieces(id) {
  const sent = await send(`/api/pieces/${id}`);
  if (wanted !== id) return null;
  if (sent.model === null) {
    say(sent.says);
    return null;
  }
  now = sent.model;
  showAll();
  return sent.model;
}

/**
 * @param {string} id
 */
async function waitForSteps(id) {
  const mine = looking;
  const here = () => mine === looking && wanted === id && asking !== id;
  for (let tries = 0; tries < lookAgainMost; tries += 1) {
    await new Promise((done) => setTimeout(done, lookAgainMs));
    if (!here()) return;
    const sent = await send(`/api/pieces/${id}`);
    if (!here()) return;
    if (sent.model === null) {
      say(sent.says);
      if (sent.status >= 400 && sent.status < 500) return;
      continue;
    }
    if (sent.model.claude.working) {
      say(askingWords);
      continue;
    }
    now = sent.model;
    if (now.claude.failed !== null) return showAsk(now);
    editing = -1;
    picked = 1;
    say("");
    stopDrawing();
    showAll();
    if (now.steps !== null) void drawStep(1);
    return;
  }
  say(noAnswerWords);
}

async function askClaude() {
  const model = now;
  if (model === null || busy) return;
  const ask = /** @type {HTMLButtonElement} */ (part("pieces-ask"));
  if (model.steps !== null && !sureAsk) {
    sureAsk = true;
    ask.textContent = replaceWords;
    return;
  }
  busy = true;
  asking = model.id;
  ask.disabled = true;
  /** @type {HTMLButtonElement} */ (part("pieces-by-hand")).disabled = true;
  line("pieces-off", "");
  say(askingWords);
  const words = /** @type {HTMLTextAreaElement} */ (part("pieces-words")).value.slice(0, makersMost);
  const sent = typedMakers.sending();
  /** @type {{ ok: boolean, says?: string }} */
  let wrote = { ok: false, says: "The drawing part couldn't be loaded. Try again in a moment." };
  try {
    const { writeSteps } = await loadShots();
    wrote = await writeSteps(model.id, words.trim() === "" ? null : words);
  } catch {}
  busy = false;
  asking = null;
  if (wrote.ok) typedMakers.saved(sent);
  if (wanted !== model.id) {
    if (now !== null && now.id === wanted) showAsk(now);
    return;
  }
  editing = -1;
  picked = 1;
  stopDrawing();
  const after = await loadPieces(model.id);
  if (wanted !== model.id) return;
  if (after === null && wrote.ok) {
    now = null;
    for (const id of ["pieces-made", "pieces-fold"]) part(id).hidden = true;
    return void waitForSteps(model.id);
  }
  if (after === null) showAsk(model);
  say(wrote.ok ? "" : (wrote.says ?? ""));
  if (after !== null && after.steps !== null) void drawStep(1);
}

async function byHand() {
  const model = now;
  if (model === null) return;
  const first = model.pieces[0];
  picked = 1;
  if (await saveSteps([{ say: /^Piece \d+$/.test(first.name) ? `Start with ${first.name.toLowerCase()}.` : `Start with the ${first.name}.`, done: "It sits flat and steady.", pieces: [first.id], on: null, where: "start", way: "as-printed", holds: "rest" }])) {
    editing = 0;
    showSteps();
    bring("start");
  }
}

async function addStep() {
  const model = now;
  if (model === null || model.steps === null) return;
  if (model.steps.length >= mostSteps) return say(`${mostSteps} steps is the most.`);
  const next = model.pieces.find((piece) => model.left.includes(piece.id));
  picked = model.steps.length + 1;
  const index = model.steps.length;
  if (await saveSteps([...model.steps, { say: next === undefined ? "Check it all over." : `Put the ${next.name} on.`, done: next === undefined ? "Nothing's loose." : "It's all the way on.", pieces: next === undefined ? [] : [next.id], on: null, where: next === undefined ? "start" : "above", way: "as-printed", holds: next === undefined ? "rest" : "push" }])) {
    editing = index;
    showSteps();
    bring("start");
  }
}

async function onTheWall() {
  const model = now;
  if (model === null) return;
  const json = { "Content-Type": "application/json" };
  const opened = await send("/api/guides/open", { method: "POST", headers: json, body: JSON.stringify({ model: model.id }) });
  if (wanted !== model.id) return;
  if (!isObject(opened.reply) || !isObject(opened.reply.open)) return say(`Couldn't put it on the wall. ${opened.says}`);
  const shown = await send("/api/bench/show", { method: "POST", headers: json, body: JSON.stringify({ what: "walk", id: `model-${model.id}` }) });
  if (wanted !== model.id) return;
  const reply = isObject(shown.reply) && shown.reply.shown === true ? shown.reply : null;
  if (reply?.wall === "opened") return say(onWallWords, true);
  say(typeof reply?.say === "string" ? reply.say : `The steps are open, but the wall didn't show them. ${shown.says}`);
}

/**
 * @param {Model} model
 * @param {HTMLElement | null} from
 */
export function openPiecesSheet(model, from) {
  wanted = model.id;
  colour = model.colour ?? null;
  looking += 1;
  if (now?.id !== model.id) now = null;
  editing = -1;
  picked = 1;
  stopDrawing();
  say(now === null ? "Taking it apart…" : "");
  part("pieces-model").textContent = model.title;
  for (const id of ["pieces-about", "pieces-joined", "pieces-fold", "pieces-writing", "pieces-made"]) part(id).hidden = true;
  /** @type {HTMLTextAreaElement} */ (part("pieces-words")).value = "";
  for (const id of ["pieces-makers", "pieces-fold"]) part(id).removeAttribute("open");
  if (typedMakers.opened(model.id)) part("pieces-makers").setAttribute("open", "");
  sheets?.open(/** @type {HTMLDialogElement} */ (part("pieces-sheet")), from);
  void loadPieces(model.id).then((read) => {
    if (read === null) return;
    if (!read.claude.working && read.claude.failed === null) say("");
    if (read.steps !== null) void drawStep(1);
    if (read.claude.working) void waitForSteps(model.id);
  });
}

/** @type {Model | null} */
let offered = null;

/**
 * @param {Model} model
 */
export async function offerPieces(model) {
  offered = model;
  part("modellib-together").hidden = true;
  line("modellib-one-piece", "");
  const sent = await send(`/api/pieces/${model.id}`);
  if (offered !== model) return;
  if (sent.status === cantTakeApart) line("modellib-one-piece", sent.says);
  if (sent.model === null) return;
  const { pieces, tooMany } = sent.model;
  part("modellib-together").hidden = pieces.length < 2;
  line("modellib-one-piece", tooMany !== null ? tooManyWords(tooMany) : "");
}

let wired = false;

/**
 * @param {Sheets} opener
 */
export function showPiecesSheet(opener) {
  sheets = opener;
  if (wired) return;
  wired = true;
  part("modellib-together").addEventListener("click", () => {
    const model = offered;
    if (model === null) return;
    /** @type {HTMLDialogElement} */ (part("modellib-sheet")).close();
    setTimeout(() => openPiecesSheet(model, null), sheetSwapMs);
  });
  part("pieces-ask").addEventListener("click", () => void askClaude());
  part("pieces-by-hand").addEventListener("click", () => void byHand());
  part("pieces-add").addEventListener("click", () => void addStep());
  part("pieces-wall").addEventListener("click", () => void onTheWall());
  part("pieces-sheet").addEventListener("close", () => {
    if (/** @type {HTMLDialogElement} */ (part("pieces-sheet")).open) return;
    typedMakers.shut();
    wanted = null;
    stopDrawing();
  });
}
