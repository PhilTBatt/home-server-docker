// @ts-check
import { barTabs, overKeptMs } from "./wall-look.js";

/** @typedef {import("./wall-look.js").LookHome} LookHome */

export const lastMinuteMs = 60_000;
export { overKeptMs };
export const homeTabsMost = 5;
const clocks = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** @param {number} ms @returns {string} */
export function setFor(ms) {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}\u00a0seconds`;
  const near = Math.round(seconds / 30) * 30;
  if (near < 3600 && near % 60 !== 0) return `${Math.floor(near / 60)}\u00a0min\u00a030`;
  const minutes = Math.round(near / 60);
  if (minutes < 60) return `${minutes}\u00a0minute${minutes === 1 ? "" : "s"}`;
  return minutes % 60 === 0 ? `${minutes / 60}\u00a0h` : `${Math.floor(minutes / 60)}\u00a0h\u00a0${String(minutes % 60).padStart(2, "0")}`;
}

/** @param {string} text @returns {string} */
function named(text) {
  const words = text.replace(/\s+/g, " ").replace(/'/g, "’").trim();
  return words === "" || /^timer$/i.test(words) ? "Timer" : words.length > 34 ? `${words.slice(0, 33).trimEnd()}…` : words.charAt(0).toUpperCase() + words.slice(1);
}

const bare = (/** @type {string} */ text) => text.replace(/\s+/g, " ").replace(/'/g, "’").replace(/^Timer(: |$)/i, "").replace(/…$/, "").trim().toLowerCase();

/** @param {import("./wall-look.js").LookNote} note @param {string} text @param {string} goes @returns {boolean} */
function isNoteOf(note, text, goes) {
  const [one, two] = [bare(note.whole?.what ?? note.what), bare(text)];
  return note.tab === "timer" && note.since.includes(goes) && (one === "" || two === "" || one.startsWith(two) || two.startsWith(one));
}

/**
 * @param {LookHome} home
 * @param {{ text: string, due: string, from: string } | null} timer
 * @param {number} now
 * @returns {LookHome}
 */
export function timerHome(home, timer, now) {
  if (timer === null || typeof timer.due !== "string") return home;
  const due = Date.parse(timer.due);
  const left = due - now;
  if (!Number.isFinite(due) || left > lastMinuteMs || left <= -overKeptMs) return home;
  const over = left <= 0;
  const seconds = Math.max(0, Math.ceil(left / 1000));
  const long = due - Date.parse(timer.from);
  const goes = clocks.format(new Date(due));
  /** @type {import("./wall-look-pen.js").LookTab} */
  const tab = {
    id: "timer",
    name: "Timer",
    body: {
      kick: named(timer.text ?? ""),
      big: over ? "Time’s up" : `${seconds}\u00a0second${seconds === 1 ? "" : "s"}`,
      sub: over ? "" : "Nearly there.",
      rows: [["Goes off", goes], ...(Number.isFinite(long) && long > 0 ? [/** @type {[string, string]} */ (["Set for", setFor(long)])] : [])],
      state: "ok",
      tone: over ? "bad" : "next",
      draw: { thing: "timer", label: over ? "0" : String(seconds), left: Math.max(0, left) / 1000, tone: over ? "bad" : "next" },
    },
  };
  const others = barTabs(home.home).filter((one) => one.id !== "timer").slice(0, homeTabsMost - 1);
  return { ...home, home: { ...home.home, opens: "timer", tabs: [tab, ...others] }, notes: home.notes.filter((note) => !isNoteOf(note, timer.text ?? "", goes)) };
}
