// @ts-check
import { clearLoad, clockAt, sayActed, sayLoad, sayWrong } from "./load-line.js";
import { createFormKey, saveKeyHeader } from "./save-key.js";

export const faultWordsMost = 200;
export const errorsMost = 10;
export const errorsForMs = 30 * 60_000;
const whatMost = 200;
const whereMost = 120;

/** @typedef {{ at: string, what: string, where: string }} PageError */
/** @typedef {{ page: string, view: string | null }} Place */
/** @typedef {{ id: string, at: string, from: "room" | "phone" | "button", words: string, phone: Place | null, wall: { page: string, tab: string | null } | null, turns: number, picture: boolean }} FaultLine */
/** @typedef {{ keptDays: number, most: number, faults: FaultLine[], guest?: boolean }} FaultList */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is FaultLine}
 */
function isLine(value) {
  return isObject(value) && typeof value.id === "string" && /^[0-9a-f]{8}$/.test(value.id) && typeof value.at === "string" && Number.isFinite(Date.parse(value.at)) && ["room", "phone", "button"].includes(/** @type {string} */ (value.from)) && typeof value.words === "string" && value.words.length <= faultWordsMost * 2 && typeof value.turns === "number" && typeof value.picture === "boolean";
}

/**
 * @param {unknown} reply
 * @returns {reply is FaultList}
 */
export function isFaultList(reply) {
  return isObject(reply) && typeof reply.keptDays === "number" && typeof reply.most === "number" && Array.isArray(reply.faults) && reply.faults.length <= 50 && reply.faults.every(isLine) && (reply.guest === undefined || typeof reply.guest === "boolean");
}

/**
 * @param {FaultLine} line
 * @param {number} [now]
 * @returns {{ what: string, note: string }}
 */
export function faultLine(line, now = Date.now()) {
  const how = line.from === "room" ? "said in the room" : line.from === "phone" ? "said on the phone" : "from this app";
  return { what: line.words === "" ? "Something was wrong" : line.words, note: `${clockAt(Date.parse(line.at), now)}, ${how}${line.picture ? ", with a picture of the wall" : ""}` };
}

/**
 * @param {FaultList} list
 * @returns {string}
 */
export function faultsSub(list) {
  if (list.guest === true) return "Hidden in guest mode";
  const count = list.faults.length;
  return count === 0 ? "Save what was going on, for Claude" : `${count} saved for Claude`;
}

/**
 * @param {{ addEventListener: (type: string, run: (event: any) => void) => void }} page
 * @returns {{ list: (now: number) => PageError[] }}
 */
export function keepPageErrors(page) {
  /** @type {PageError[]} */
  let kept = [];
  const keep = (/** @type {unknown} */ what, /** @type {string} */ where) => {
    const words = String(what ?? "").slice(0, whatMost);
    const last = kept.at(-1);
    if (words === "" || (last?.what === words && last.where === where)) return;
    kept = [...kept, { at: new Date().toISOString(), what: words, where }].slice(-errorsMost);
  };
  const fileOf = (/** @type {unknown} */ file) => (typeof file === "string" ? (file.split(/[?#]/)[0].split("/").at(-1) ?? "") : "");
  page.addEventListener("error", (event) => keep(event.message, `${fileOf(event.filename)}:${event.lineno ?? 0}`.slice(0, whereMost)));
  page.addEventListener("unhandledrejection", (event) => {
    const line = /([\w.-]+\.js)[^:\s]*:(\d+)/.exec(typeof event.reason?.stack === "string" ? event.reason.stack : "");
    keep(event.reason?.message ?? event.reason, line === null ? "" : `${line[1]}:${line[2]}`.slice(0, whereMost));
  });
  return { list: (now) => kept.filter((one) => now - Date.parse(one.at) <= errorsForMs) };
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
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
function errorText(reply, status) {
  return isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${status}`;
}

/**
 * @param {{ page: { addEventListener: (type: string, run: (event: any) => void) => void }, place: () => Place, typed: { read: () => string, forget: () => void }, say: (text: string) => void }} parts
 */
export function createFaults(parts) {
  const errors = keepPageErrors(parts.page);
  const formKey = createFormKey();
  /** @type {Place | null} */
  let before = null;
  let saving = false;
  let on = false;
  let guest = false;
  /** @type {FaultList | null} */
  let last = null;
  const words = /** @type {HTMLInputElement} */ (part("faults-words"));
  const press = /** @type {HTMLButtonElement} */ (part("faults-save"));
  const quick = /** @type {HTMLButtonElement} */ (part("talk-wrong"));
  const status = part("faults-status");

  /**
   * @param {string} text
   * @returns {Promise<string>}
   */
  async function send(text) {
    const here = parts.place();
    const page = here.page === "health" ? before : here;
    const body = { words: text, from: "button", page, errors: errors.list(Date.now()) };
    try {
      const response = await fetch("/api/faults", { method: "POST", headers: { "Content-Type": "application/json", [saveKeyHeader]: formKey.keyFor(text) }, body: JSON.stringify(body) });
      /** @type {unknown} */
      const reply = await response.json().catch(() => null);
      formKey.answered();
      return response.ok ? "" : `Couldn't save it: ${errorText(reply, response.status)}.`;
    } catch {
      return "Couldn't reach the API, so it wasn't saved.";
    }
  }

  /**
   * @param {string} text
   * @param {(wrong: string) => void} done
   */
  async function save(text, done) {
    if (saving) return;
    saving = press.disabled = quick.disabled = true;
    done(await send(text.trim().slice(0, faultWordsMost)));
    saving = press.disabled = quick.disabled = false;
  }

  /** @param {string} id */
  async function remove(id) {
    try {
      const response = await fetch(`/api/faults/${id}`, { method: "DELETE" });
      /** @type {unknown} */
      const reply = await response.json().catch(() => null);
      if (!response.ok && response.status !== 404) return sayWrong(status, `Couldn't delete it: ${errorText(reply, response.status)}.`);
      sayActed(status, "Deleted.");
      await load();
    } catch {
      sayWrong(status, "Couldn't reach the API.");
    }
  }

  function draw() {
    if (last === null) return;
    part("faults-sub").textContent = faultsSub(last);
    part("faults-form").hidden = last.guest === true;
    part("faults-list").replaceChildren(...last.faults.map((line) => {
      const shown = faultLine(line);
      const row = document.createElement("li");
      row.className = "row";
      const text = document.createElement("span");
      text.className = "row-words";
      const what = document.createElement("span");
      what.className = "door-name";
      what.textContent = shown.what;
      const note = document.createElement("span");
      note.className = "row-sub";
      note.textContent = shown.note;
      text.append(what, note);
      const gone = document.createElement("button");
      gone.type = "button";
      gone.className = "plain";
      gone.textContent = "Delete";
      gone.setAttribute("aria-label", `Delete: ${shown.what}`);
      gone.addEventListener("click", () => {
        gone.disabled = true;
        void remove(line.id).finally(() => (gone.disabled = false));
      });
      row.append(text, gone);
      return row;
    }));
  }

  /** @param {string} why */
  function unread(why) {
    if (last === null) part("faults-sub").textContent = "Couldn't read the hub";
    sayLoad(status, why);
    return false;
  }

  /** @returns {Promise<boolean>} */
  async function load() {
    try {
      const response = await fetch("/api/faults");
      /** @type {unknown} */
      const reply = await response.json().catch(() => null);
      if (!response.ok || !isFaultList(reply)) {
        return unread(`Couldn't load what's been saved: ${response.ok ? "the API's reply wasn't what this page expected" : errorText(reply, response.status)}.`);
      }
      last = reply;
      draw();
      clearLoad(status);
      return true;
    } catch {
      return unread("Couldn't reach the API.");
    }
  }

  part("faults-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void save(words.value, (wrong) => {
      if (wrong !== "") return sayWrong(status, wrong);
      words.value = "";
      sayActed(status, "Saved. Tell Claude to look at it: he can read it within 5 minutes.");
      void load();
    });
  });
  quick.addEventListener("click", () => {
    const text = parts.typed.read();
    void save(text, (wrong) => {
      if (wrong === "") parts.typed.forget();
      parts.say(wrong === "" ? "Saved what just happened, for Claude to look at." : wrong);
    });
  });

  return {
    load,
    /** @param {Place} place */
    seen(place) {
      if (place.page !== "health") before = { page: place.page, view: place.view };
    },
    /** @param {boolean} now */
    show(now) {
      on = now;
      part("faults-card").hidden = !on;
      quick.hidden = !on || guest;
    },
    /** @param {boolean} now */
    guests(now) {
      guest = now;
      quick.hidden = !on || guest;
    },
  };
}
