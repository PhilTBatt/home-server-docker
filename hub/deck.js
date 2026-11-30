// @ts-check

/**
 * @typedef {"back" | "find-phone" | "projector-on" | "projector-off" | "music-play-pause" | "music-next" | "timer-5" | "timer-25" | "mode-normal" | "mode-bedtime" | "mode-coding" | "mode-gaming" | "mode-guest" | "mode-away" | "page-today" | "page-weather" | "page-server" | "page-music" | "page-remember"} DeckButtonId
 * @typedef {"wall" | "findPhone" | "projector" | "spotify" | "reminders" | "modes"} DeckNeeds
 * @typedef {{ id: DeckButtonId, label: string, needs: DeckNeeds, ask: string | null, page: string | null }} DeckButton
 * @typedef {{ button: DeckButtonId, presses: number }} DeckMost
 * @typedef {{ keys: 6 | 8 | 15 | 32, model: string, columns: number, rows: number, buttons: DeckButtonId[], presses: Record<DeckButtonId, number>, total: number, most: DeckMost[], since: string | null }} DeckView
 * @typedef {{ kind: "button", button: DeckButton } | { kind: "more", sheet: number, sheets: number } | { kind: "empty" }} DeckKey
 * @typedef {{ method: "POST", path: string, body: string }} DeckRequest
 * @typedef {Partial<Record<DeckNeeds, boolean | undefined>>} DeckSwitches
 */

/** @type {readonly DeckButton[]} */
export const deckCatalog = [
  { id: "back", label: "Wall back", needs: "wall", ask: null, page: null },
  { id: "find-phone", label: "Find phone", needs: "findPhone", ask: "Ring the phone at top priority?", page: null },
  { id: "projector-on", label: "Projector on", needs: "projector", ask: null, page: null },
  { id: "projector-off", label: "Projector off", needs: "projector", ask: "Switch the projector off?", page: null },
  { id: "music-play-pause", label: "Play / pause", needs: "spotify", ask: null, page: null },
  { id: "music-next", label: "Next song", needs: "spotify", ask: null, page: null },
  { id: "timer-5", label: "5 min timer", needs: "reminders", ask: null, page: null },
  { id: "timer-25", label: "25 min timer", needs: "reminders", ask: null, page: null },
  { id: "mode-normal", label: "Normal", needs: "modes", ask: null, page: null },
  { id: "mode-bedtime", label: "Bedtime", needs: "modes", ask: null, page: null },
  { id: "mode-coding", label: "Coding", needs: "modes", ask: null, page: null },
  { id: "mode-gaming", label: "Gaming", needs: "modes", ask: null, page: null },
  { id: "mode-guest", label: "Guest", needs: "modes", ask: "Switch to guest mode? Voice can't switch it off again.", page: null },
  { id: "mode-away", label: "Away", needs: "modes", ask: "Switch to away mode?", page: null },
  { id: "page-today", label: "Today", needs: "wall", ask: null, page: "today" },
  { id: "page-weather", label: "Weather", needs: "wall", ask: null, page: "weather" },
  { id: "page-server", label: "Server", needs: "wall", ask: null, page: "server" },
  { id: "page-music", label: "Music", needs: "wall", ask: null, page: "music" },
  { id: "page-remember", label: "Remember", needs: "wall", ask: null, page: "remember" },
];

export const deckIds = deckCatalog.map((one) => one.id);
export const deckSizes = [
  { keys: 6, model: "Mini", columns: 3, rows: 2 },
  { keys: 8, model: "Neo", columns: 4, rows: 2 },
  { keys: 15, model: "MK.2", columns: 5, rows: 3 },
  { keys: 32, model: "XL", columns: 8, rows: 4 },
];
export const timerMinutes = { "timer-5": 5, "timer-25": 25 };
export const deckAskMs = 8000;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1_000_000_000;
}

/**
 * @param {unknown} value
 * @returns {value is DeckButtonId}
 */
export function isDeckId(value) {
  return typeof value === "string" && /** @type {string[]} */ (deckIds).includes(value);
}

/**
 * @param {unknown} value
 * @returns {value is DeckView}
 */
export function isDeckView(value) {
  if (!isObject(value)) return false;
  const size = deckSizes.find((one) => one.keys === value.keys);
  if (size === undefined || value.model !== size.model || value.columns !== size.columns || value.rows !== size.rows) return false;
  if (!Array.isArray(value.buttons) || value.buttons.length > 64 || !value.buttons.every(isDeckId)) return false;
  const presses = value.presses;
  if (!isObject(presses) || Object.keys(presses).length > 64 || !Object.entries(presses).every(([key, count]) => isDeckId(key) && isCount(count))) return false;
  if (!isCount(value.total)) return false;
  if (!Array.isArray(value.most) || value.most.length > 5 || !value.most.every((one) => isObject(one) && isDeckId(one.button) && isCount(one.presses) && one.presses > 0)) return false;
  return value.since === null || (typeof value.since === "string" && value.since.length <= 30 && Number.isFinite(Date.parse(value.since)));
}

/**
 * @param {boolean} on
 * @param {typeof fetch} ask
 * @returns {Promise<{ shown: boolean, view: DeckView | null }>}
 */
export async function deckFirstLook(on, ask) {
  if (!on) return { shown: false, view: null };
  try {
    const response = await ask("/api/deck", { cache: "no-store" });
    if (!response.ok) return { shown: false, view: null };
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    return { shown: true, view: isDeckView(reply) ? reply : null };
  } catch {
    return { shown: false, view: null };
  }
}

/**
 * @param {unknown} value
 * @returns {value is { button: DeckButtonId, presses: number, saved: boolean }}
 */
export function isPressed(value) {
  return isObject(value) && isDeckId(value.button) && isCount(value.presses) && typeof value.saved === "boolean";
}

/**
 * @param {DeckView} view
 * @param {DeckSwitches} switches
 * @param {string[] | null} wallPages
 * @returns {DeckButton[]}
 */
export function deckButtonsFor(view, switches, wallPages) {
  return deckCatalog.filter((one) => view.buttons.includes(one.id) && switches[one.needs] === true && (one.page === null || wallPages === null || wallPages.includes(one.page)));
}

/**
 * @param {DeckButton[]} buttons
 * @param {number} keys
 * @param {number} sheet
 * @returns {{ keys: DeckKey[], sheet: number, sheets: number }}
 */
export function deckLayout(buttons, keys, sheet) {
  const room = buttons.length <= keys ? keys : keys - 1;
  const sheets = Math.max(1, Math.ceil(buttons.length / room));
  const shown = ((sheet % sheets) + sheets) % sheets;
  /** @type {DeckKey[]} */
  const laid = buttons.slice(shown * room, shown * room + room).map((button) => ({ kind: "button", button }));
  while (laid.length < room) laid.push({ kind: "empty" });
  if (sheets > 1) laid.push({ kind: "more", sheet: shown, sheets });
  return { keys: laid, sheet: shown, sheets };
}

/**
 * @param {DeckButtonId} id
 * @returns {string}
 */
export function labelOf(id) {
  return deckCatalog.find((one) => one.id === id)?.label ?? id;
}

/**
 * @param {DeckView} view
 * @returns {string[]}
 */
export function mostLines(view) {
  return view.most.map((one) => `${labelOf(one.button)} \u00b7 ${one.presses}`);
}

/**
 * @param {DeckView} view
 * @param {(at: string) => string} day
 * @returns {string}
 */
export function countLine(view, day) {
  if (view.since === null || view.total === 0) return "No presses counted yet. Each button you use is counted here, numbers only.";
  return `${view.total} ${view.total === 1 ? "press" : "presses"} since ${day(view.since)}.`;
}

/**
 * @param {DeckView} view
 * @returns {string | null}
 */
export function sizeLine(view) {
  const used = Object.values(view.presses).filter((count) => count > 0).length;
  if (used === 0) return null;
  const fits = deckSizes.find((one) => one.keys >= used) ?? deckSizes[deckSizes.length - 1];
  return `You've used ${used} different ${used === 1 ? "button" : "buttons"}: a Stream Deck ${fits.model} (${fits.keys} keys) would hold ${used === 1 ? "it" : "them"}.`;
}

/**
 * @param {DeckButton} button
 * @param {Date} now
 * @param {boolean | null} playing
 * @returns {DeckRequest}
 */
export function deckRequest(button, now, playing) {
  const id = button.id;
  if (id === "back") return { method: "POST", path: "/api/wall/page/back", body: JSON.stringify({ by: "wand" }) };
  if (button.page !== null) return { method: "POST", path: "/api/wall/page", body: JSON.stringify({ page: button.page, by: "wand" }) };
  if (id === "find-phone") return { method: "POST", path: "/api/phone/find", body: "{}" };
  if (id === "projector-on" || id === "projector-off") return { method: "POST", path: "/api/projector/power", body: JSON.stringify({ on: id === "projector-on" }) };
  if (id === "music-play-pause") return { method: "POST", path: playing === true ? "/api/spotify/pause" : "/api/spotify/play", body: "{}" };
  if (id === "music-next") return { method: "POST", path: "/api/spotify/next", body: "{}" };
  if (id === "timer-5" || id === "timer-25") {
    const minutes = timerMinutes[id];
    return { method: "POST", path: "/api/reminders", body: JSON.stringify({ text: `${minutes} minute timer`, at: new Date(now.getTime() + minutes * 60_000).toISOString(), timer: true }) };
  }
  return { method: "POST", path: "/api/mode", body: JSON.stringify({ mode: id.slice("mode-".length), by: "phone" }) };
}

/**
 * @param {DeckButton} button
 * @param {boolean | null} playing
 * @returns {string}
 */
export function doneLine(button, playing) {
  if (button.id === "back") return "Sent the wall back to its main page.";
  if (button.page !== null) return `Opened ${button.label} on the wall.`;
  if (button.id === "find-phone") return "Ringing the phone.";
  if (button.id === "projector-on") return "Switching the projector on.";
  if (button.id === "projector-off") return "Switching the projector off.";
  if (button.id === "music-play-pause") return playing === true ? "Paused." : "Playing.";
  if (button.id === "music-next") return "Skipped to the next song.";
  if (button.id === "timer-5" || button.id === "timer-25") return `Timer set for ${timerMinutes[button.id]} minutes.`;
  return `Switched to ${button.label.toLowerCase()} mode.`;
}

/**
 * @param {DeckView} view
 * @param {{ button: DeckButtonId, presses: number }} pressed
 * @param {Date} now
 * @returns {DeckView}
 */
export function afterPress(view, pressed, now) {
  /** @type {Record<DeckButtonId, number>} */
  const presses = { ...view.presses, [pressed.button]: pressed.presses };
  const total = Object.values(presses).reduce((sum, count) => sum + count, 0);
  const most = deckIds
    .map((button, index) => ({ button, presses: presses[button] ?? 0, index }))
    .filter((one) => one.presses > 0)
    .sort((a, b) => b.presses - a.presses || a.index - b.index)
    .slice(0, 5)
    .map(({ button, presses: count }) => ({ button, presses: count }));
  return { ...view, presses, total, most, since: view.since ?? now.toISOString() };
}
