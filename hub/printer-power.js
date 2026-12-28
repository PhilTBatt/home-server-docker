// @ts-check

/**
 * @typedef {{ allowed: boolean, why: string | null, confirm: "hot" | "unseen" | null }} PowerOff
 * @typedef {{ waiting: string[], on: boolean | null, watts: number | null, problem: string | null, auto: boolean, keepOnce: boolean, coolBelow: number, line: string | null, last: string | null, off: PowerOff }} Power
 * @typedef {{ energyWh: number | null, pencePerKwh: number | null, electricityPence: number | null, filamentPence: number | null, totalPence: number | null }} PrintCost
 * @typedef {{ shown: boolean, now: string, line: string, on: { off: boolean }, off: { off: boolean, ask: { title: string, words: string, button: string } | null, confirm: "hot" | "unseen" | null }, why: string, auto: boolean, keep: boolean, ticks: boolean }} PowerCardView
 */

export const offAsks = /** @type {const} */ ({
  hot: { title: "Turn the printer off while it's hot?", button: "Turn it off anyway" },
  unseen: { title: "Turn the printer off without seeing it?", button: "Turn it off anyway" },
});
export const filamentUnknown = "Filament cost: not known yet";
const hiddenCharacters = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function line(value) {
  return value === null || (typeof value === "string" && value !== "" && value.length <= 240 && !hiddenCharacters.test(value));
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function amount(value, most) {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= most);
}

/**
 * @param {unknown} value
 * @returns {value is Power | null | undefined}
 */
export function isPower(value) {
  if (value === null || value === undefined) return true;
  if (!isObject(value) || !(value.on === null || typeof value.on === "boolean") || !amount(value.watts, 4000) || typeof value.auto !== "boolean" || typeof value.keepOnce !== "boolean") return false;
  if (typeof value.coolBelow !== "number" || !Number.isInteger(value.coolBelow) || value.coolBelow < 30 || value.coolBelow > 60 || !line(value.problem) || !line(value.line) || !line(value.last)) return false;
  if (!Array.isArray(value.waiting) || value.waiting.length > 4 || !value.waiting.every((name) => typeof name === "string" && /^PRINTER_PLUG_[A-Z_]{1,20}$/.test(name))) return false;
  const off = value.off;
  return isObject(off) && typeof off.allowed === "boolean" && line(off.why) && (off.confirm === null || off.confirm === "hot" || off.confirm === "unseen");
}

/**
 * @param {unknown} value
 * @returns {value is PrintCost | null | undefined}
 */
export function isCost(value) {
  if (value === null || value === undefined) return true;
  return isObject(value) && amount(value.energyWh, 1_000_000) && amount(value.pencePerKwh, 500) && amount(value.electricityPence, 1_000_000) && amount(value.filamentPence, 1_000_000) && amount(value.totalPence, 2_000_000);
}

/**
 * @param {number} pence
 * @returns {string}
 */
export function moneyWords(pence) {
  if (pence >= 100) return `£${(pence / 100).toFixed(2)}`;
  if (pence < 0.05) return "under 0.1p";
  return `${pence < 10 ? Math.round(pence * 10) / 10 : Math.round(pence)}p`;
}

/**
 * @param {number} wh
 * @returns {string}
 */
export function energyWords(wh) {
  return wh < 1000 ? `${Math.round(wh)} Wh` : `${Math.round(wh / 10) / 100} kWh`;
}

/**
 * @param {PrintCost | null | undefined} cost
 * @returns {string[]}
 */
export function costFacts(cost) {
  if (cost === null || cost === undefined) return [];
  /** @type {string[]} */
  const facts = [];
  if (cost.pencePerKwh !== null) facts.push(cost.energyWh === null || cost.electricityPence === null ? "Electricity: not measured" : `Electricity: ${moneyWords(cost.electricityPence)} (${energyWords(cost.energyWh)} at ${cost.pencePerKwh}p a kWh)`);
  facts.push(cost.filamentPence === null ? filamentUnknown : `Filament: ${moneyWords(cost.filamentPence)}`);
  if (cost.totalPence !== null) facts.push(`Cost in all: ${moneyWords(cost.totalPence)}`);
  return facts;
}

/**
 * @param {{ guest?: true, power?: Power | null }} reply
 * @param {boolean} [old]
 * @returns {PowerCardView}
 */
export function powerView(reply, old = false) {
  const power = reply.power ?? null;
  /** @type {PowerCardView} */
  const blank = { shown: false, now: "", line: "", on: { off: true }, off: { off: true, ask: null, confirm: null }, why: "", auto: false, keep: false, ticks: false };
  if (reply.guest === true || power === null) return blank;
  if (power.problem !== null && power.on === null) return { ...blank, shown: true, now: "Not known", line: power.problem, auto: power.auto, keep: power.keepOnce, ticks: power.waiting.length === 0 };
  const now = power.on === null ? "Reading the plug…" : power.on ? `On${power.watts === null ? "" : ` · ${power.watts < 10 ? Math.round(power.watts * 10) / 10 : Math.round(power.watts)} W ${old ? "when last read" : "now"}`}` : "Off";
  const known = power.on !== null;
  const confirm = power.off.allowed ? power.off.confirm : null;
  return {
    shown: true,
    now,
    line: power.line ?? power.last ?? "",
    on: { off: !known || power.on === true },
    off: { off: !known || power.on === false || !power.off.allowed, confirm, ask: confirm === null ? null : { ...offAsks[confirm], words: `${power.off.why ?? ""}.` } },
    why: power.on === true && !power.off.allowed ? (power.off.why ?? "") : "",
    auto: power.auto,
    keep: power.keepOnce,
    ticks: true,
  };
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

/** @type {PowerCardView | null} */
let shown = null;

/**
 * @param {{ guest?: true, power?: Power | null }} reply
 * @param {boolean} [old]
 */
export function showPower(reply, old = false) {
  const view = powerView(reply, old);
  shown = view;
  part("printer-power").hidden = !view.shown;
  if (!view.shown) return;
  part("printer-power-now").textContent = view.now;
  for (const [id, text] of /** @type {const} */ ([["printer-power-line", view.line], ["printer-power-why", view.why]])) {
    part(id).textContent = text;
    part(id).hidden = text === "";
  }
  /** @type {HTMLButtonElement} */ (part("printer-power-on")).disabled = view.on.off;
  /** @type {HTMLButtonElement} */ (part("printer-power-off")).disabled = view.off.off;
  part("printer-power-ticks").hidden = !view.ticks;
  const auto = /** @type {HTMLInputElement} */ (part("printer-power-auto"));
  const keep = /** @type {HTMLInputElement} */ (part("printer-power-keep"));
  if (document.activeElement !== auto) auto.checked = view.auto;
  if (document.activeElement !== keep) keep.checked = view.keep;
  keep.disabled = !view.auto;
}

/**
 * @param {{ send: (path: string, body: unknown, good: string, bad: string, control: HTMLButtonElement | null) => Promise<boolean>, ask: (from: HTMLElement, ask: { title: string, words: string, button: string }, yes: () => Promise<void>) => void, close: () => void }} deps
 */
export function wirePower(deps) {
  const on = /** @type {HTMLButtonElement} */ (part("printer-power-on"));
  const off = /** @type {HTMLButtonElement} */ (part("printer-power-off"));
  on.addEventListener("click", () => void deps.send("/api/printer/power", { on: true }, "The printer's power is on.", "Couldn't turn it on", on));
  off.addEventListener("click", () => {
    const view = shown;
    if (view === null || view.off.off) return;
    const confirm = view.off.confirm;
    if (view.off.ask === null || confirm === null) return void deps.send("/api/printer/power", { on: false }, "The printer's power is off.", "Couldn't turn it off", off);
    deps.ask(off, view.off.ask, async () => {
      await deps.send("/api/printer/power", { on: false, confirm }, "The printer's power is off.", "Couldn't turn it off", null);
      deps.close();
    });
  });
  const auto = /** @type {HTMLInputElement} */ (part("printer-power-auto"));
  const keep = /** @type {HTMLInputElement} */ (part("printer-power-keep"));
  auto.addEventListener("change", () => {
    const ticked = auto.checked;
    auto.blur();
    void deps.send("/api/printer/power/auto", { on: ticked }, ticked ? "The hub will turn the printer off after a print has finished and cooled." : "The hub will leave the printer on after prints.", "Couldn't keep that", null);
  });
  keep.addEventListener("change", () => {
    const ticked = keep.checked;
    keep.blur();
    void deps.send("/api/printer/power/keep", { on: ticked }, ticked ? "It'll be left on after this print." : "Back to turning off after the print.", "Couldn't keep that", null);
  });
}
