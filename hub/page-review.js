// @ts-check
import { followGuests } from "./guests-come.js";
import { endAsks } from "./ask-ends.js";
import { copiedWords, draftsFrom, groupWords, groupsOf, guestWords, isGuestView, isReviewView, notCopiedWords, noteToSend, nothingToCopyWords, nothingUpWords, offWords, pageNow, pileWords, positionWords, progressWords, refusedWords, todoText } from "./page-review-view.js";
import { asideWords } from "./load-line.js";
import { loadWords } from "./settings-view.js";

/** @typedef {import("./page-review-view.js").ReviewView} ReviewView */
/** @typedef {import("./page-review-view.js").ReviewPage} ReviewPage */

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(id) {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element;
}

endAsks(globalThis);
const message = byId("pr-message");
const all = byId("pr-all");
const position = byId("pr-position");
const title = byId("pr-title");
const about = byId("pr-about");
const pile = byId("pr-pile");
const finished = /** @type {HTMLButtonElement} */ (byId("pr-finished"));
const needs = /** @type {HTMLButtonElement} */ (byId("pr-needs"));
const bin = /** @type {HTMLButtonElement} */ (byId("pr-bin"));
const unsort = /** @type {HTMLButtonElement} */ (byId("pr-unsort"));
const noteForm = /** @type {HTMLFormElement} */ (byId("pr-note-form"));
const note = /** @type {HTMLTextAreaElement} */ (byId("pr-note"));
const back = /** @type {HTMLButtonElement} */ (byId("pr-back"));
const next = /** @type {HTMLButtonElement} */ (byId("pr-next"));
const nextUnsorted = /** @type {HTMLButtonElement} */ (byId("pr-next-unsorted"));
const again = /** @type {HTMLButtonElement} */ (byId("pr-again"));
const status = byId("pr-status");
const progress = byId("pr-progress");
const groups = byId("pr-groups");
const copy = /** @type {HTMLButtonElement} */ (byId("pr-copy"));
const copyStatus = byId("pr-copy-status");
const todo = /** @type {HTMLTextAreaElement} */ (byId("pr-todo"));

/** @type {ReviewView | null} */
let view = null;
/** @type {string | null} */
let picked = null;
/** @type {string | null} */
let noteFor = null;
const draftsKey = "hub-review-notes";
const drafts = draftsFrom(readDrafts());
/** @type {Set<string>} */
const openGroups = new Set();
let busy = false;

/**
 * @returns {string | null}
 */
function readDrafts() {
  try {
    return sessionStorage.getItem(draftsKey);
  } catch {
    return null;
  }
}

/**
 * @param {ReviewPage} page
 * @param {string} text
 */
function keepDraft(page, text) {
  if (text === "" || text === page.note) delete drafts[page.id];
  else drafts[page.id] = text;
  try {
    sessionStorage.setItem(draftsKey, JSON.stringify(drafts));
  } catch {}
}

/**
 * @param {string} tag
 * @param {string} className
 * @param {string} text
 * @returns {HTMLElement}
 */
function made(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

/**
 * @param {ReviewPage} page
 * @param {ReviewPage | null} now
 * @returns {HTMLElement}
 */
function pageButton(page, now) {
  const button = /** @type {HTMLButtonElement} */ (made("button", now !== null && now.id === page.id ? "pr-page is-now" : "pr-page", ""));
  button.type = "button";
  button.append(made("span", "pr-page-title", page.off ? `${page.title} (switched off)` : page.title));
  if (page.note !== null) button.append(made("span", "pr-page-note", page.note));
  button.addEventListener("click", () => void pick(page));
  const item = document.createElement("li");
  item.append(button);
  return item;
}

function render() {
  if (view === null) return;
  const now = pageNow(view, picked);
  const none = now === null;
  position.textContent = none ? "" : positionWords(view, now);
  title.textContent = none ? "No page yet" : now.title;
  about.textContent = none ? nothingUpWords : (now.about ?? (now.say === null ? "" : `Say "${now.say}" to open it.`));
  pile.textContent = none ? "" : pileWords(now);
  pile.className = none || now.pile === null ? "pr-pile" : `pr-pile is-${now.pile.replace(" ", "-")}`;
  finished.classList.toggle("is-on", !none && now.pile === "finished");
  needs.classList.toggle("is-on", !none && now.pile === "needs work");
  bin.classList.toggle("is-on", !none && now.pile === "binned");
  for (const button of [finished, needs, bin, again]) button.disabled = busy || none;
  unsort.disabled = busy || none || now.pile === null;
  again.disabled = busy || none || now.off;
  for (const button of [back, next, nextUnsorted, copy]) button.disabled = busy;
  if (!none && drafts[now.id] !== undefined) {
    noteFor = now.id;
    note.value = drafts[now.id];
  }
  const noting = !none && now.pile === "needs work" && noteFor === now.id;
  noteForm.hidden = !noting;
  progress.textContent = progressWords(view.counts);
  groups.replaceChildren(
    ...groupsOf(view.pages).map((group) => {
      const details = document.createElement("details");
      details.className = "pr-group";
      details.open = openGroups.has(group.key);
      details.addEventListener("toggle", () => {
        if (details.open) openGroups.add(group.key);
        else openGroups.delete(group.key);
      });
      details.append(made("summary", "", groupWords(group)));
      if (group.pages.length === 0) details.append(made("p", "pr-none small", "None."));
      else {
        const list = document.createElement("ul");
        list.className = "pr-pages";
        list.append(...group.pages.map((page) => pageButton(page, now)));
        details.append(list);
      }
      return details;
    }),
  );
}

/**
 * @returns {Promise<boolean>}
 */
async function load() {
  try {
    const response = await fetch("/api/page-review");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status === 401) {
      message.textContent = "Log in on the hub page first, then come back.";
      all.hidden = true;
      return false;
    }
    if (!response.ok) {
      message.textContent = response.status === 404 ? offWords : loadWords("the page review", reply, response.status);
      all.hidden = true;
      return false;
    }
    if (isGuestView(reply)) {
      message.textContent = guestWords;
      all.hidden = true;
      return false;
    }
    if (!isReviewView(reply)) {
      message.textContent = "Couldn't load the page review: the hub's answer wasn't what this page expects. Reload the page once; if it stays, the page and the hub are from different updates.";
      all.hidden = true;
      return false;
    }
    view = reply;
    message.textContent = asideWords(reply, "your page review", "page-review.json", "the pages you'd sorted before then, and your notes on them, are back to not reviewed");
    all.hidden = false;
    render();
    return true;
  } catch {
    message.textContent = "Couldn't reach the hub. Check you're on the home Wi-Fi or Tailscale, then reload.";
    return false;
  }
}

/**
 * @param {string} method
 * @param {string} path
 * @param {unknown} [body]
 * @returns {Promise<boolean>}
 */
async function send(method, path, body) {
  if (busy) return false;
  busy = true;
  render();
  let done = false;
  try {
    const response = await fetch(`/api/page-review${path}`, body === undefined ? { method } : { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    done = response.ok;
    status.textContent = done ? "" : refusedWords(reply, response.status);
  } catch {
    status.textContent = "Couldn't reach the hub. Check you're on the home Wi-Fi or Tailscale, then try again.";
  }
  busy = false;
  await load();
  return done;
}

/**
 * @param {ReviewPage} page
 */
async function pick(page) {
  noteFor = null;
  if (page.off) {
    picked = page.id;
    status.textContent = "That page is switched off, so it can be sorted but not shown.";
    render();
    return;
  }
  if (await send("POST", "/show", { page: page.id })) picked = null;
  render();
  title.scrollIntoView({ block: "center" });
}

/**
 * @param {string} step
 */
async function step(step) {
  noteFor = null;
  if (await send("POST", "/show", { step })) picked = null;
  render();
}

/**
 * @returns {ReviewPage | null}
 */
function current() {
  return view === null ? null : pageNow(view, picked);
}

finished.addEventListener("click", () => {
  const now = current();
  if (now === null) return;
  noteFor = null;
  void send("POST", "/pile", { pile: "finished", page: now.id });
});

needs.addEventListener("click", async () => {
  const now = current();
  if (now === null) return;
  if (now.pile !== "needs work" && !(await send("POST", "/pile", { pile: "needs work", page: now.id }))) return;
  noteFor = now.id;
  note.value = drafts[now.id] ?? current()?.note ?? "";
  render();
  note.focus();
});

bin.addEventListener("click", () => {
  const now = current();
  if (now === null) return;
  noteFor = null;
  void send("POST", "/pile", { pile: "binned", page: now.id });
});

unsort.addEventListener("click", () => {
  const now = current();
  if (now === null) return;
  noteFor = null;
  void send("DELETE", `/${now.id}`);
});

note.addEventListener("input", () => {
  const now = current();
  if (now !== null) keepDraft(now, note.value);
});

noteForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const now = current();
  if (now === null) return;
  if (await send("POST", "/pile", { pile: "needs work", page: now.id, note: noteToSend(note.value) })) {
    keepDraft(now, "");
    noteFor = null;
    status.textContent = "Saved.";
    render();
  }
});

back.addEventListener("click", () => void step("back"));
next.addEventListener("click", () => void step("next"));
nextUnsorted.addEventListener("click", () => void step("next unsorted"));

again.addEventListener("click", () => {
  const now = current();
  if (now !== null) void pick(now);
});

copy.addEventListener("click", async () => {
  if (view === null) return;
  const text = todoText(view.pages);
  if (text === "") {
    todo.hidden = true;
    copyStatus.textContent = nothingToCopyWords;
    return;
  }
  todo.value = text;
  try {
    await navigator.clipboard.writeText(text);
    todo.hidden = true;
    copyStatus.textContent = copiedWords;
  } catch {
    todo.hidden = false;
    todo.focus();
    todo.select();
    copyStatus.textContent = notCopiedWords;
  }
});

void load();
followGuests({ all, load, busy: () => busy });
