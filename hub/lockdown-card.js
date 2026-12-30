// @ts-check
import { within } from "./kept.js";

/**
 * @typedef {object} LockdownView
 * @property {boolean} locked
 * @property {string | null} since
 * @property {"voice" | "phone" | null} by
 * @property {boolean} unreadable
 * @property {boolean} pinSet
 * @property {true} [confirm]
 */

/**
 * @param {unknown} reply
 * @returns {reply is LockdownView}
 */
export function isLockdown(reply) {
  if (typeof reply !== "object" || reply === null || Array.isArray(reply)) return false;
  const fields = /** @type {Record<string, unknown>} */ (reply);
  const since = fields.since === null || (typeof fields.since === "string" && fields.since.length <= 40 && Number.isFinite(Date.parse(fields.since)));
  return typeof fields.locked === "boolean" && since && (fields.by === null || fields.by === "voice" || fields.by === "phone") && typeof fields.unreadable === "boolean" && typeof fields.pinSet === "boolean" && (fields.confirm === undefined || fields.confirm === true);
}

/**
 * @param {LockdownView} view
 * @param {(at: Date) => string} clock
 * @returns {{ line: string; lock: boolean; undo: boolean; pinForm: boolean; oldPin: boolean }}
 */
export function lockdownShows(view, clock) {
  if (!view.locked) return { line: `If a key leaks, the room's full or something looks wrong, this stops every outside connection, blanks the wall, mutes the room mic and pauses Claude Code's hub tools.${view.pinSet ? "" : " Set an undo PIN first: without one, a lockdown can only be undone on the server."}`, lock: true, undo: false, pinForm: true, oldPin: view.pinSet };
  const how = view.unreadable ? "Its saved state couldn't be read, so it stayed locked." : `Locked ${view.by === "voice" ? "by voice" : "from the phone"}${view.since === null ? "" : ` at ${clock(new Date(view.since))}`}.`;
  if (!view.pinSet) return { line: `Locked down. ${how} No undo PIN was set, so it can only be undone on the server.`, lock: false, undo: false, pinForm: false, oldPin: false };
  return { line: `Locked down. ${how} Only a device logged in to the hub can undo it, with your undo PIN.`, lock: false, undo: true, pinForm: false, oldPin: false };
}

/**
 * @param {LockdownView} view
 * @returns {{ name: string, sub: string }}
 */
export function lockdownFold(view) {
  if (view.locked) return { name: "Locked down", sub: "" };
  return { name: "Lockdown, off", sub: view.pinSet ? "" : "No undo PIN set: it could only be undone on the server" };
}

/**
 * @param {{ locked: boolean | null, logins: number | null }} seen
 * @returns {{ text: string, look: boolean } | null}
 */
export function securityLine(seen) {
  const logins = seen.logins === null ? null : `${seen.logins} ${seen.logins === 1 ? "login" : "logins"}`;
  const parts = (seen.locked === true ? ["Locked down", logins] : [logins, seen.locked === null ? null : "Not locked down"]).filter((part) => part !== null);
  return parts.length === 0 ? null : { text: parts.join(" \u00b7 "), look: seen.locked === true };
}

export const lockAskLine = "Lock everything down?";
export const answerStaysMs = 2 * 60_000;
export const postMostMs = 15_000;

/**
 * @param {{ card: HTMLElement; text: HTMLElement; lock: HTMLButtonElement; ask: HTMLElement; askText: HTMLElement; undo: HTMLButtonElement; sure: HTMLElement; pin: HTMLInputElement; yes: HTMLButtonElement; keep: HTMLButtonElement; fold: HTMLDetailsElement; heading: HTMLElement; state: HTMLElement; pinFold: HTMLDetailsElement; pinName: HTMLElement; pinForm: HTMLElement; oldBox: HTMLElement; oldPin: HTMLInputElement; newPin: HTMLInputElement; savePin: HTMLButtonElement }} parts
 * @param {{ fetch?: typeof fetch; clock?: (at: Date) => string; seen?: (locked: boolean | null) => void; looked?: (view: LockdownView | "off" | "unread") => void; showing?: () => boolean }} [deps]
 * @returns {{ busy(): boolean; load(): Promise<void | false | null>; askLock(): Promise<void>; shut(): void; cancelLock(): void; lock(): Promise<void>; askUndo(): void; keep(): void; undo(): Promise<void>; savePin(): Promise<void> }}
 */
export function lockdownCard(parts, deps = {}) {
  const get = deps.fetch ?? globalThis.fetch.bind(globalThis);
  const clock = deps.clock ?? ((/** @type {Date} */ at) => at.toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", hour: "2-digit", minute: "2-digit" }));
  const showing = deps.showing ?? (() => true);
  let busy = false;
  let confirm = false;
  let locked = false;
  /** @type {string | null} */
  let folded = null;
  let runs = 0;
  /** @type {{ line: string, locked: boolean, at: number } | null} */
  let answered = null;
  /** @param {LockdownView} view */
  const show = (view) => {
    const shown = lockdownShows(view, clock);
    deps.seen?.(view.locked);
    deps.looked?.(view);
    locked = view.locked;
    const closed = lockdownFold(view);
    parts.heading.textContent = closed.name;
    parts.state.textContent = closed.sub;
    const how = `${view.locked} ${view.pinSet}`;
    if (view.locked) parts.fold.open = true;
    else if (folded?.startsWith("true") === true) parts.fold.open = false;
    if (how !== folded) parts.pinFold.open = !view.locked && !view.pinSet;
    folded = how;
    answered = null;
    confirm = view.confirm === true;
    parts.text.textContent = shown.line;
    parts.lock.hidden = !shown.lock;
    parts.ask.hidden = true;
    parts.undo.hidden = !shown.undo;
    parts.sure.hidden = true;
    parts.pinForm.hidden = !shown.pinForm;
    parts.pinFold.hidden = !shown.pinForm;
    parts.oldBox.hidden = !shown.oldPin;
    parts.savePin.textContent = shown.oldPin ? "Change undo PIN" : "Set undo PIN";
    parts.pinName.textContent = shown.oldPin ? "Change undo PIN" : "Set an undo PIN";
    parts.pin.value = "";
    parts.oldPin.value = "";
    parts.newPin.value = "";
    parts.card.classList.toggle("locked-down", view.locked);
  };
  /** @param {string} line */
  const say = (line) => {
    parts.text.textContent = line;
    parts.sure.hidden = true;
    parts.ask.hidden = true;
  };
  /** @param {string} line */
  const unread = (line) => {
    say(locked ? `${line} It was locked down when last read.` : line);
    parts.heading.textContent = "Lockdown";
    parts.state.textContent = line;
    if (locked) parts.fold.open = true;
    deps.looked?.("unread");
  };
  /**
   * @param {string} path
   * @param {unknown} body
   * @returns {Promise<{ ok: boolean; reply: unknown; why: string }>}
   */
  const post = async (path, body) => {
    runs += 1;
    const response = await get(path, { method: "POST", signal: within(postMostMs), headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    const error = typeof reply === "object" && reply !== null ? /** @type {Record<string, unknown>} */ (reply).error : undefined;
    return { ok: response.ok, reply, why: typeof error === "string" ? error.slice(0, 200) : `the API replied ${response.status}` };
  };
  /** @param {string} line */
  const answer = (line) => {
    parts.text.textContent = line;
    parts.text.scrollIntoView?.({ block: "nearest" });
    answered = { line, locked, at: Date.now() };
  };
  /** @param {string} line */
  const sayStillLocked = (line) => {
    parts.pin.value = "";
    say(line);
    answer(line);
    parts.undo.hidden = false;
  };
  const card = {
    busy: () => busy || (showing() && (!parts.ask.hidden || !parts.sure.hidden || [parts.pin, parts.oldPin, parts.newPin].some((one) => one.value !== ""))),
    async load() {
      const run = ++runs;
      const overtaken = () => run !== runs || card.busy();
      try {
        const response = await get("/api/lockdown");
        const view = await response.json().catch(() => null);
        if (overtaken()) return null;
        if (response.status === 404) {
          parts.card.hidden = true;
          deps.looked?.("off");
          return;
        }
        parts.card.hidden = false;
        if (!response.ok || !isLockdown(view)) {
          deps.seen?.(null);
          unread("Couldn't read the lockdown.");
          return false;
        } else {
          const kept = answered;
          show(view);
          if (kept !== null && kept.locked === view.locked && Date.now() - kept.at < answerStaysMs) {
            parts.text.textContent = kept.line;
            answered = kept;
          }
        }
      } catch {
        if (overtaken()) return null;
        parts.card.hidden = false;
        deps.seen?.(null);
        unread("Couldn't reach the API.");
        return false;
      }
    },
    async askLock() {
      if (!confirm) return card.lock();
      if (busy) return;
      parts.askText.textContent = lockAskLine;
      parts.lock.hidden = true;
      parts.ask.hidden = false;
    },
    shut() {
      if (!parts.fold.open && locked) parts.fold.open = true;
      if (parts.fold.open && parts.pinFold.open) return;
      parts.oldPin.value = "";
      parts.newPin.value = "";
      if (!parts.fold.open && !parts.ask.hidden) card.cancelLock();
    },
    cancelLock() {
      parts.ask.hidden = true;
      parts.lock.hidden = false;
    },
    async lock() {
      if (busy) return;
      busy = true;
      parts.ask.hidden = true;
      parts.lock.hidden = false;
      parts.lock.disabled = true;
      try {
        const asked = await post("/api/lockdown", { by: "phone" });
        if (!asked.ok || !isLockdown(asked.reply)) answer(`Couldn't lock it down: ${asked.why}.`);
        else show(asked.reply);
      } catch {
        answer("Couldn't reach the API to lock it down.");
      } finally {
        busy = false;
        parts.lock.disabled = false;
      }
    },
    askUndo() {
      parts.undo.hidden = true;
      parts.sure.hidden = false;
    },
    keep() {
      parts.pin.value = "";
      parts.sure.hidden = true;
      parts.undo.hidden = false;
    },
    async undo() {
      if (busy) return;
      busy = true;
      parts.yes.disabled = true;
      try {
        const asked = await post("/api/lockdown/undo/ask", {});
        const challenge = typeof asked.reply === "object" && asked.reply !== null ? /** @type {Record<string, unknown>} */ (asked.reply).challenge : undefined;
        if (!asked.ok || typeof challenge !== "string") {
          sayStillLocked(`Couldn't undo it: ${asked.why}.`);
          return;
        }
        const undone = await post("/api/lockdown/undo", { challenge, pin: parts.pin.value });
        parts.pin.value = "";
        if (!undone.ok || !isLockdown(undone.reply)) sayStillLocked(`Couldn't undo it: ${undone.why}.`);
        else show(undone.reply);
      } catch {
        sayStillLocked("Couldn't reach the API to undo it.");
      } finally {
        busy = false;
        parts.yes.disabled = false;
      }
    },
    async savePin() {
      if (busy) return;
      busy = true;
      parts.savePin.disabled = true;
      try {
        const body = parts.oldBox.hidden ? { pin: parts.newPin.value } : { pin: parts.newPin.value, oldPin: parts.oldPin.value };
        const saved = await post("/api/lockdown/pin", body);
        if (!saved.ok || !isLockdown(saved.reply)) {
          parts.newPin.value = "";
          parts.oldPin.value = "";
          answer(`Couldn't save the PIN: ${saved.why}.`);
        } else {
          show(saved.reply);
          answer("Undo PIN saved. You'll need it to undo a lockdown.");
        }
      } catch {
        answer("Couldn't reach the API to save the PIN.");
      } finally {
        busy = false;
        parts.savePin.disabled = false;
      }
    },
  };
  return card;
}
