// @ts-check
import { createHalfTyped, halfTypedWords, openAgainWords, saveWaitMs, stillTypingWords } from "./half-typed.js";
import { icon } from "./icons.js";
import { within } from "./kept.js";
import { clearLoad, sayLoad } from "./load-line.js";
import { kindLooks } from "./make-card.js";
import { askMaking, damagedMakingWords, emptyMakingWords, holds, inKinds, isMakingReply, oddMakingWords, pieceRow, piecesLine, projectIn, putIn, startProject, takeOut, thingsIn } from "./making.js";
import { agoText } from "./projects.js";

/**
 * @typedef {import("./making.js").Making} Making
 * @typedef {import("./making.js").MakingLink} MakingLink
 * @typedef {import("./making.js").Piece} Piece
 * @typedef {import("./make-card.js").ThingKind} ThingKind
 * @typedef {{ open: (sheet: HTMLDialogElement, from?: HTMLElement | null) => void, pick: (button: HTMLElement, choice: import("./sheets.js").Choice) => void }} Sheets
 * @typedef {{ sheets: Sheets, open: (piece: Pick<import("./make-card.js").Thing, "kind" | "id" | "now">) => Promise<string | null>, kinds: () => ThingKind[], all: () => void }} Deps
 */

export const recentMost = 2;
export const swapMs = 120;
export const sureWords = "Tap again to delete it. The things in it stay where they are.";
export const offWords = "Those can't be read just now, or that part of the hub is off.";
export const deleteWords = "Delete this project";
export const unsavedWords = halfTypedWords;
/** @type {Readonly<Record<ThingKind, string>>} */
export const noneYetWords = {
  "design": "No designs yet. Make one in the Design studio, in Workshop.",
  "robot": "No robots yet. Make one in the Robotics studio, in Workshop.",
  "circuit": "No circuits yet. Make one in the Circuit studio, in Workshop.",
  "pc": "No PC builds yet. Make one in the PC studio, in Workshop.",
  "model": "No models yet. Add one in Workshop, under Models.",
  "print": "No past prints yet. One shows here once the printer has finished it.",
  "to-print": "Nothing to print yet. Add something in Workshop, under Print.",
  "log": "No log entries yet. Add one in Workshop, under Log.",
  "repo": "No code of yours found on GitHub yet. Make a repo there first.",
};
/** @type {Readonly<Partial<Record<ThingKind, string>>>} */
const whichWords = { "pc": "Which PC build?", "to-print": "Which thing to print?", "repo": "Which project of yours on GitHub?" };

/** @type {Deps | null} */
let deps = null;
/** @type {Making[]} */
let held = [];
/** @type {string | null} */
let openId = null;
/** @type {Piece | null} */
let adding = null;
/** @type {string[]} */
let order = [];
let sure = false;
let hidden = false;
/** @type {{ name: string, next: string, notes: string }} */
let was = { name: "", next: "", notes: "" };
const typedIn = createHalfTyped(() => ["making-name", "making-next", "making-notes"].map(field));
const typedNew = createHalfTyped(() => [field("addto-name")]);
let asked = 0;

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
 * @param {string} [words]
 * @returns {HTMLElement}
 */
function made(tag, name, words) {
  const one = document.createElement(tag);
  if (name !== "") one.className = name;
  if (words !== undefined) one.textContent = words;
  return one;
}

/**
 * @param {string} name
 * @param {string} [words]
 * @returns {HTMLButtonElement}
 */
function button(name, words) {
  const one = /** @type {HTMLButtonElement} */ (made("button", name, words));
  one.type = "button";
  return one;
}

/**
 * @param {string} id
 * @returns {HTMLDialogElement}
 */
function dialog(id) {
  return /** @type {HTMLDialogElement} */ (part(id));
}

/**
 * @param {string} id
 * @returns {HTMLInputElement}
 */
function field(id) {
  return /** @type {HTMLInputElement} */ (part(id));
}

/**
 * @param {Making} project
 * @param {number} now
 * @returns {HTMLElement}
 */
function projectCard(project, now) {
  const card = button("card projects-card making-one");
  const top = made("span", "projects-card-top");
  top.append(made("span", "projects-card-name", project.name));
  card.append(top, made("span", "projects-card-last", `Changed ${agoText(project.changed, now)}`), made("span", "making-pieces", piecesLine(project)), made("span", `projects-card-next${project.next === null ? " projects-card-next-empty" : ""}`, project.next === null ? "No next step yet" : `Next: ${project.next.text}`));
  card.addEventListener("click", () => openMaking(project.id, card));
  return card;
}

/**
 * @param {Making} project
 * @returns {HTMLElement}
 */
function recentRow(project) {
  const row = button("card carry-on making-recent");
  const picture = made("span", "door-icon tone-accent");
  picture.append(icon("folder"));
  const words = made("span", "row-words");
  words.append(made("span", "door-name", project.name), made("span", "row-sub", project.next === null ? piecesLine(project) : `Next: ${project.next.text}`));
  row.append(picture, words);
  row.addEventListener("click", () => openMaking(project.id, row));
  return row;
}

/**
 * @param {{ guest: boolean, damaged: boolean, projects: Making[] }} reply
 */
function show(reply) {
  held = reply.projects;
  const now = Date.now();
  part("making-guest").hidden = !reply.guest;
  part("making-damaged").hidden = !reply.damaged;
  part("making-empty").hidden = reply.guest || reply.damaged || held.length > 0;
  part("making-list").replaceChildren(...held.map((project) => projectCard(project, now)));
  part("make-projects").replaceChildren(...held.slice(0, recentMost).map(recentRow));
  part("make-projects-head").hidden = held.length === 0;
  const all = part("make-all");
  all.hidden = held.length <= recentMost;
  all.textContent = `All ${held.length} projects`;
  const start = part("make-start");
  start.hidden = reply.guest || reply.damaged || held.length > 0;
  if (dialog("making-sheet").open && openId !== null) {
    const project = held.find((one) => one.id === openId);
    if (project === undefined) dialog("making-sheet").close();
    else showPieces(project);
  }
  if (dialog("addto-sheet").open) showChoices();
}

function forgetShown() {
  hidden = true;
  show({ guest: false, damaged: false, projects: [] });
  for (const id of ["making-empty", "make-start"]) part(id).hidden = true;
  dialog("making-sheet").close();
  dialog("addto-sheet").close();
}

export function hushMaking() {
  asked += 1;
  forgetShown();
}

export async function loadMaking() {
  const lines = [part("making-status"), part("make-projects-status")];
  const turn = (asked += 1);
  const answer = await askMaking("");
  if (turn !== asked) return true;
  if (!answer.ok || !isMakingReply(answer.reply)) {
    if (answer.status === 423) forgetShown();
    for (const line of lines) sayLoad(line, `Couldn't read what you're making: ${answer.ok ? oddMakingWords : answer.words}.`);
    return false;
  }
  for (const line of lines) clearLoad(line);
  hidden = answer.reply.guest;
  show(answer.reply);
  return true;
}

/**
 * @param {import("./making.js").Answer} answer
 * @returns {Making | null}
 */
function kept(answer) {
  const project = answer.ok ? projectIn(answer.reply) : null;
  if (project === null || hidden) return project;
  asked += 1;
  show({ guest: false, damaged: false, projects: [project, ...held.filter((one) => one.id !== project.id)] });
  return project;
}

/**
 * @param {import("./making.js").Answer} answer
 * @returns {string}
 */
function why(answer) {
  return answer.ok ? oddMakingWords : answer.words;
}

/**
 * @param {Making} project
 */
function showPieces(project) {
  const now = Date.now();
  part("making-pieces-line").textContent = piecesLine(project);
  part("making-pieces").replaceChildren(...inKinds(project.links).map((link) => {
    const view = pieceRow(link, now);
    const row = made("li", "row making-piece");
    const open = button("making-open");
    const picture = made("span", `door-icon tone-${view.tone}`);
    picture.append(icon(view.icon));
    const words = made("span", "row-words");
    words.append(made("span", "door-name", view.title), made("span", "row-sub", view.line));
    open.append(picture, words);
    open.disabled = view.gone;
    open.setAttribute("aria-label", `Open ${view.title}, ${view.line}`);
    open.addEventListener("click", () => openPiece(link));
    const out = button("round making-out", "×");
    out.setAttribute("aria-label", `Take ${view.title} out of this project`);
    out.addEventListener("click", async () => {
      out.disabled = true;
      const answer = await takeOut(project, link);
      const status = part("making-sheet-status");
      if (kept(answer) === null) {
        out.disabled = false;
        status.textContent = `Couldn't take it out: ${why(answer)}.`;
      } else status.textContent = `${view.title} is out of this project. It's still where it was.`;
    });
    row.append(open, out);
    return row;
  }));
}

/**
 * @param {MakingLink} link
 */
function openPiece(link) {
  dialog("making-sheet").close();
  setTimeout(async () => {
    const problem = await deps?.open(link);
    if (typeof problem !== "string") return;
    for (const id of ["making-status", "make-status"]) part(id).textContent = problem;
  }, swapMs);
}

function typed() {
  return { name: field("making-name").value, next: field("making-next").value, notes: field("making-notes").value };
}

/**
 * @param {typeof was} words
 */
function fill(words) {
  field("making-name").value = words.name;
  field("making-next").value = words.next;
  field("making-notes").value = words.notes;
}

/**
 * @param {string} id
 * @param {HTMLElement | null} from
 */
export function openMaking(id, from) {
  const project = held.find((one) => one.id === id);
  if (project === undefined || deps === null) return;
  openId = id;
  sure = false;
  part("making-sheet-title").textContent = project.name;
  was = { name: project.name, next: project.next?.text ?? "", notes: project.notes };
  fill(was);
  part("making-sheet-status").textContent = typedIn.opened(id) ? unsavedWords : "";
  part("making-delete").textContent = deleteWords;
  showPieces(project);
  deps.sheets.open(dialog("making-sheet"), from);
}

/**
 * @param {Event} event
 */
async function save(event) {
  event.preventDefault();
  const id = openId;
  const status = part("making-sheet-status");
  const name = field("making-name").value.trim();
  if (id === null) return;
  if (name === "") {
    status.textContent = "Give it a name.";
    return;
  }
  const sending = typedIn.sending();
  const sent = typed();
  const next = sent.next.trim();
  const body = { ...(name === was.name ? {} : { name }), ...(next === was.next ? {} : { next: next === "" ? null : next }), ...(sent.notes === was.notes ? {} : { notes: sent.notes }) };
  if (Object.keys(body).length === 0) {
    status.textContent = "Saved.";
    return;
  }
  const called = was.name;
  status.textContent = "Saving…";
  const answer = await askMaking(`/${id}`, { method: "PUT", body, signal: within(saveWaitMs) });
  const project = kept(answer);
  const here = typedIn.still(sending);
  if (project === null) {
    if (here) status.textContent = `Couldn't save it: ${why(answer)}.`;
    else if (!hidden) part("making-status").textContent = `${called}: couldn't save it: ${why(answer)}. ${openAgainWords}`;
    return;
  }
  typedIn.saved(sending);
  if (!here) return;
  was = sent;
  part("making-sheet-title").textContent = project.name;
  status.textContent = "Saved.";
}

async function remove() {
  const id = openId;
  if (id === null) return;
  if (!sure) {
    sure = true;
    part("making-delete").textContent = sureWords;
    return;
  }
  const called = was.name;
  const answer = await askMaking(`/${id}`, { method: "DELETE", signal: within(saveWaitMs) });
  if (!answer.ok) {
    if (openId === id) part("making-sheet-status").textContent = `Couldn't delete it: ${answer.words}.`;
    else if (!hidden) part("making-status").textContent = `${called}: couldn't delete it: ${answer.words}.`;
    return;
  }
  if (openId === id) dialog("making-sheet").close();
  if (hidden) return;
  asked += 1;
  show({ guest: false, damaged: false, projects: held.filter((one) => one.id !== id) });
  part("making-status").textContent = "Deleted.";
}

function pickKind() {
  const from = part("making-add");
  deps?.sheets.pick(from, {
    title: "What sort of thing?",
    options: deps.kinds().map((kind) => ({ id: kind, name: kindLooks[kind].word })),
    chosen: null,
    picked: (kind) => void setTimeout(() => void pickThing(/** @type {ThingKind} */ (kind)), swapMs),
  });
}

/**
 * @param {unknown} reply
 * @returns {boolean}
 */
function isOff(reply) {
  return typeof reply === "object" && reply !== null && "off" in reply && reply.off === true;
}

/**
 * @param {ThingKind} kind
 */
async function pickThing(kind) {
  const project = held.find((one) => one.id === openId);
  const status = part("making-sheet-status");
  if (project === undefined || deps === null) return;
  const answer = await askMaking(`/things?kind=${kind}`);
  if (!dialog("making-sheet").open || openId !== project.id) return;
  const things = answer.ok ? thingsIn(answer.reply, kind) : null;
  if (things === null) {
    status.textContent = `Couldn't look for one: ${why(answer)}.`;
    return;
  }
  const left = things.filter((one) => !holds(project, one));
  if (left.length === 0) {
    status.textContent = things.length > 0 ? "They're all in this project already." : isOff(answer.reply) ? offWords : noneYetWords[kind];
    return;
  }
  const now = Date.now();
  deps.sheets.pick(part("making-add"), {
    title: whichWords[kind] ?? `Which ${kindLooks[kind].word.toLowerCase()}?`,
    options: left.map((one) => ({ id: one.id, name: one.name, ...(Date.parse(one.changed) > 0 ? { note: agoText(one.changed, now) } : {}) })),
    chosen: null,
    picked: async (id) => {
      const thing = left.find((one) => one.id === id);
      if (thing === undefined) return;
      const sent = await putIn(project, thing);
      status.textContent = kept(sent) === null ? `Couldn't add it: ${why(sent)}.` : `${thing.name} is in.`;
    },
  });
}

function showChoices() {
  const piece = adding;
  order = [...held.map((one) => one.id).filter((id) => !order.includes(id)), ...order];
  const listed = piece === null ? [] : [...held].sort((one, other) => order.indexOf(one.id) - order.indexOf(other.id));
  part("addto-list").replaceChildren(...listed.map((project) => {
    const inIt = piece !== null && holds(project, piece);
    const option = button("option");
    option.setAttribute("aria-pressed", String(inIt));
    option.append(made("span", "option-name", project.name), made("span", "option-note", inIt ? "In it" : piecesLine(project)));
    option.addEventListener("click", async () => {
      if (piece === null) return;
      option.disabled = true;
      const answer = inIt ? await takeOut(project, piece) : await putIn(project, piece);
      const status = part("addto-status");
      if (kept(answer) === null) {
        option.disabled = false;
        status.textContent = `Couldn't ${inIt ? "take it out" : "add it"}: ${why(answer)}.`;
      } else status.textContent = inIt ? `Taken out of ${project.name}.` : `Added to ${project.name}.`;
    });
    return option;
  }));
}

/**
 * @param {Piece | null} piece
 * @param {HTMLElement | null} from
 */
export async function addToProject(piece, from) {
  if (deps === null) return;
  adding = piece;
  order = [];
  part("addto-title").textContent = piece === null ? "A new project" : "Add to a project";
  part("addto-thing").textContent = piece === null ? "Its circuits, models, prints and notes stay together." : `${kindLooks[piece.kind].word}: ${piece.name}`;
  part("addto-label").textContent = piece === null ? "What are you making?" : "Or start a new one";
  part("addto-status").textContent = "";
  field("addto-name").value = "";
  part("addto-status").textContent = typedNew.opened(piece === null ? "new" : `${piece.kind} ${piece.id}`) ? unsavedWords : "";
  showChoices();
  deps.sheets.open(dialog("addto-sheet"), from);
  await loadMaking();
}

let starting = false;

/**
 * @param {Event} event
 */
async function start(event) {
  event.preventDefault();
  if (starting) return;
  const status = part("addto-status");
  const name = field("addto-name").value.trim();
  if (name === "") {
    status.textContent = "Give the project a name.";
    return;
  }
  starting = true;
  const sending = typedNew.sending();
  const answer = await startProject(name, adding, within(saveWaitMs));
  starting = false;
  const project = kept(answer);
  const here = typedNew.still(sending);
  if (project === null) {
    if (here) status.textContent = `Couldn't start it: ${why(answer)}.`;
    else if (!hidden) part("making-status").textContent = `Couldn't start ${name}: ${why(answer)}. ${openAgainWords}`;
    return;
  }
  typedNew.saved(sending);
  if (!here) {
    if (typedNew.reopened(sending)) status.textContent = stillTypingWords;
    return;
  }
  field("addto-name").value = "";
  typedNew.opened(sending.key ?? "new");
  if (adding !== null) {
    status.textContent = `Started ${project.name}, with this in it.`;
    return;
  }
  dialog("addto-sheet").close();
  setTimeout(() => openMaking(project.id, null), swapMs);
}

let wired = false;

/**
 * @param {Deps} given
 */
export function showMakingCard(given) {
  deps = given;
  part("making-card").hidden = false;
  if (wired) return;
  wired = true;
  part("making-empty").textContent = emptyMakingWords;
  part("making-damaged").textContent = damagedMakingWords;
  for (const id of ["making-new", "make-start"]) part(id).addEventListener("click", () => void addToProject(null, part(id)));
  part("make-all").addEventListener("click", () => deps?.all());
  part("making-form").addEventListener("submit", (event) => void save(event));
  part("making-delete").addEventListener("click", () => void remove());
  part("making-add").addEventListener("click", pickKind);
  part("addto-form").addEventListener("submit", (event) => void start(event));
  part("making-sheet").addEventListener("close", () => {
    if (dialog("making-sheet").open) return;
    typedIn.shut();
    openId = null;
    sure = false;
  });
  part("addto-sheet").addEventListener("close", () => {
    if (dialog("addto-sheet").open) return;
    typedNew.shut();
    adding = null;
  });
}
