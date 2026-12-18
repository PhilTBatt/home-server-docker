// @ts-check

export const switchGroups = ["hub", "hand", "jarvis"];
export const flippings = ["on", "chores-off", "off"];
export const flipShownMs = 6000;
export const mostSwitchRows = 110;
export const blockColumns = 6;
export const roomyRows = 3;
export const mostBlockRows = 4;
export const mostCategories = blockColumns * mostBlockRows - 1;
export const mostCategoryRows = 30;
export const panelColumns = 3;
export const panelBox = { height: 544, pad: 18, edge: 1, head: 21, after: 14, row: 26, rowGap: 10 };
export const panelRows = Math.floor((panelBox.height - 2 * (panelBox.pad + panelBox.edge) - panelBox.head - panelBox.after + panelBox.rowGap) / (panelBox.row + panelBox.rowGap));
export const mostPanelSwitches = panelColumns * panelRows;
export const blockBox = { width: 1216, height: 560, gap: 12, padX: 12, padY: 10, edge: 1, title: 18, count: 18, after: 6, dot: 10, dotGap: 4, smallDot: 6, smallGap: 3, name: 16, nameGap: 12, letter: 6.4 };

/**
 * @typedef {{ key: string, label: string, on: boolean, value: string, flip: string | null }} SwitchRow
 * @typedef {{ id: string, rows: SwitchRow[] }} SwitchGroup
 * @typedef {{ key: string, name: string, on: boolean }} SwitchDot
 * @typedef {{ id: string, name: string, rows: SwitchDot[] }} SwitchCategory
 * @typedef {{ kind: "switches", flipping: string, groups: SwitchGroup[], jarvisAgeMs: number | null, categories?: unknown, phone?: unknown }} Switchboard
 * @typedef {{ key: string, label: string, on: boolean, sub: string, hand: boolean, flipped: boolean }} SwitchView
 * @typedef {{ id: string, title: string, count: string, rows: SwitchView[], empty: string, more: string }} PanelView
 * @typedef {{ text: string, on: boolean, flipped: boolean }} DotRow
 * @typedef {{ his: boolean, title: string, count: string, span: number, small: boolean, lines: number, dots: { on: boolean, flipped: boolean }[], names: { text: string, flipped: boolean }[], more: string, note: string }} BlockView
 * @typedef {{ panels: PanelView[], how: string, said: string, rows?: number, blocks?: BlockView[] }} SwitchboardView
 * @typedef {Record<string, { on: boolean, at: number }>} SeenSwitches
 */

const plainName = /^[A-Za-z0-9](?:[A-Za-z0-9 ,.:;'?!%()&+/-]*[A-Za-z0-9.?!%)])?$/;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} row
 * @returns {boolean}
 */
function isRow(row) {
  return isObject(row) && typeof row.key === "string" && /^[A-Z_]{2,40}$/.test(row.key) && typeof row.label === "string" && row.label.length > 0 && row.label.length <= 40 && typeof row.on === "boolean" && typeof row.value === "string" && /^[a-z]{1,12}$/.test(row.value) && (row.flip === null || (typeof row.flip === "string" && /^switch-(on|off)-[a-z-]{2,30}$/.test(row.flip)));
}

/**
 * @param {unknown} row
 * @returns {boolean}
 */
function isDot(row) {
  return isObject(row) && Object.keys(row).length === 3 && typeof row.key === "string" && /^[A-Z][A-Z0-9_]{1,39}$/.test(row.key) && typeof row.name === "string" && row.name.length <= 48 && plainName.test(row.name) && typeof row.on === "boolean";
}

/**
 * @param {unknown} category
 * @returns {boolean}
 */
function isCategory(category) {
  return isObject(category) && Object.keys(category).length === 3 && typeof category.id === "string" && /^[a-z]{2,20}$/.test(category.id) && typeof category.name === "string" && category.name.length <= 40 && plainName.test(category.name) && Array.isArray(category.rows) && category.rows.length > 0 && category.rows.length <= mostCategoryRows && category.rows.every(isDot);
}

/**
 * @param {unknown} categories
 * @returns {SwitchCategory[] | null}
 */
export function categoriesOf(categories) {
  if (!Array.isArray(categories) || categories.length === 0 || categories.length > mostCategories || !categories.every(isCategory)) return null;
  /** @type {SwitchCategory[]} */
  const checked = categories;
  const keys = checked.flatMap((category) => category.rows.map((row) => row.key));
  return new Set(checked.map((category) => category.id)).size === checked.length && new Set(keys).size === keys.length ? checked : null;
}

/**
 * @param {number} dots
 * @param {number} span
 * @param {number} rows
 * @param {number} titleLines
 * @returns {{ small: boolean, lines: number, letters: number }}
 */
export function blockFit(dots, span, rows, titleLines) {
  const box = blockBox;
  const width = (span * (box.width - (blockColumns - 1) * box.gap)) / blockColumns + (span - 1) * box.gap - 2 * (box.padX + box.edge);
  const room = (box.height - (rows - 1) * box.gap) / rows - 2 * (box.padY + box.edge) - titleLines * box.title - box.count - box.after;
  /** @type {(size: number, gap: number) => number} */
  const tall = (size, gap) => (dots === 0 ? -box.after : Math.ceil(dots / Math.floor((width + gap) / (size + gap))) * (size + gap) - gap);
  const small = tall(box.dot, box.dotGap) > room;
  return { small, lines: Math.max(0, Math.floor((room - tall(small ? box.smallDot : box.dot, small ? box.smallGap : box.dotGap) - box.after) / box.name)), letters: Math.floor((width - (span - 1) * box.nameGap) / span / box.letter) };
}

/**
 * @param {unknown} value
 * @returns {value is Switchboard}
 */
export function isSwitchboard(value) {
  if (!isObject(value) || value.kind !== "switches" || !flippings.includes(String(value.flipping)) || !Array.isArray(value.groups) || value.groups.length !== switchGroups.length) return false;
  if (!(value.jarvisAgeMs === null || (typeof value.jarvisAgeMs === "number" && Number.isFinite(value.jarvisAgeMs) && value.jarvisAgeMs >= 0))) return false;
  return value.groups.every((group, i) => isObject(group) && group.id === switchGroups[i] && Array.isArray(group.rows) && group.rows.length <= mostSwitchRows && group.rows.every(isRow));
}

/**
 * @param {SwitchRow[]} rows
 * @returns {string}
 */
function countOf(rows) {
  return `${rows.filter((row) => row.on).length} of ${rows.length} on`;
}

const countNames = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

/**
 * @param {number} hand
 * @returns {string}
 */
export function byHandWords(hand) {
  if (hand < 1) return "";
  return hand === 1 ? ", and the one marked by hand is never flipped for you" : `, and the ${countNames[hand] ?? String(hand)} marked by hand are never flipped for you`;
}

/**
 * @param {SwitchView[]} rows
 * @returns {{ rows: SwitchView[], more: string }}
 */
export function panelFit(rows) {
  if (rows.length <= mostPanelSwitches) return { rows, more: "" };
  const shown = rows.slice(0, mostPanelSwitches - 1);
  const rest = rows.slice(mostPanelSwitches - 1);
  return { rows: shown, more: `and ${rest.length} more, ${rest.filter((row) => row.on).length} on` };
}

/**
 * @param {string} flipping
 * @param {number} [hand]
 * @returns {string}
 */
export function howWords(flipping, hand = 0) {
  if (flipping === "on") return `With JARVIS_HUB_ACTIONS on, say “switch on reminders” and Jarvis asks for your yes first; then the server flips it in api/.env and restarts the hub, putting it back if the hub doesn't come back. Jarvis's own switches change in jarvis/.env${byHandWords(hand)}.`;
  if (flipping === "chores-off") return "Dev chores are off (CHORES), so nothing here is flipped for you: change a switch in api/.env and restart the API. Jarvis's own switches change in jarvis/.env.";
  return "Switch flipping is off (SWITCHES), so nothing here is flipped for you: change a switch in api/.env and restart the API. Jarvis's own switches change in jarvis/.env.";
}

export const phoneApplySays = "Or change most of them on the phone's Switches page, then Apply.";

/**
 * @param {string} flipping
 * @param {number} main
 * @param {boolean} [phone]
 * @returns {string}
 */
export function howWordsByCategory(flipping, main, phone = false) {
  const lit = "A lit dot is a switch that's on, or set to a choice, in api/.env, as the hub read it when it started. Only switches that are on are named here; every switch's name is on the phone's Switches page.";
  if (flipping === "on") return `${lit} With JARVIS_HUB_ACTIONS on, say “switch on reminders” and Jarvis asks for your yes first, for the ${main} main switches.${phone ? ` ${phoneApplySays}` : ""} Jarvis's own switches change in jarvis/.env.`;
  return `${lit} ${flipping === "chores-off" ? "Dev chores are off (CHORES)" : "Switch flipping is off (SWITCHES)"}, so nothing is flipped for you: change a switch in api/.env and restart the API. Jarvis's own switches change in jarvis/.env.`;
}

/**
 * @param {string} title
 * @param {DotRow[]} rows
 * @param {number} span
 * @param {number} blockRows
 * @param {boolean} his
 * @returns {BlockView}
 */
function blockOf(title, rows, span, blockRows, his) {
  const fit = blockFit(rows.length, span, blockRows, his ? 1 : 2);
  const lit = rows.filter((row) => row.on);
  const listed = [...rows.filter((row) => row.flipped).map((row) => ({ text: `${row.text} · now ${row.on ? "on" : "off"}`, on: row.on, flipped: true })), ...lit.filter((row) => !row.flipped)];
  /** @type {(count: number, andMore: boolean) => number} */
  const tall = (count, andMore) => {
    let lines = andMore && count % span === 0 ? 1 : 0;
    for (let at = 0; at < count; at += span) lines += listed.slice(at, Math.min(count, at + span)).some((row) => row.text.length > fit.letters) ? 2 : 1;
    return lines;
  };
  let shown = listed.length;
  if (tall(shown, false) > fit.lines) {
    shown -= 1;
    while (shown > 0 && tall(shown, true) > fit.lines) shown -= 1;
    if (shown === 0 && listed[0].flipped && tall(1, false) <= fit.lines) shown = 1;
  }
  const named = listed.slice(0, shown);
  const unnamed = lit.length - named.filter((row) => row.on).length;
  const more = fit.lines === 0 || rows.length === 0 ? "" : listed.length === 0 ? "all off" : unnamed > 0 && shown > 0 && tall(shown, true) <= fit.lines ? `+${unnamed} more on` : "";
  return { his, title, count: rows.length === 0 ? "Not told yet" : `${lit.length} of ${rows.length} on`, span, small: fit.small, lines: fit.lines, dots: rows.map((row) => ({ on: row.on, flipped: row.flipped })), names: named.map((row) => ({ text: row.text, flipped: row.flipped })), more, note: rows.length === 0 ? "He sends his switches every 5 minutes while he runs with JARVIS_HUB_TOOLS on." : "" };
}

/**
 * @param {Switchboard} board
 * @param {SeenSwitches} seen
 * @param {number} now
 * @returns {{ view: SwitchboardView, seen: SeenSwitches }}
 */
export function switchboardView(board, seen, now) {
  /** @type {SeenSwitches} */
  const next = {};
  /** @type {(row: SwitchRow, hand: boolean) => SwitchView} */
  const viewOf = (row, hand) => {
    const before = seen[row.key];
    const at = before === undefined || before.on === row.on ? (before?.at ?? -Infinity) : now;
    next[row.key] = { on: row.on, at };
    const label = row.value === "on" || row.value === "off" ? row.label : `${row.label} · ${row.value}`;
    return { key: row.key, label, on: row.on, sub: hand ? `${row.key} · by hand` : row.key, hand, flipped: now - at < flipShownMs };
  };
  const [hub, hand, jarvis] = board.groups;
  const hubRows = [...hub.rows.map((row) => viewOf(row, false)), ...hand.rows.map((row) => viewOf(row, true))];
  const jarvisRows = jarvis.rows.map((row) => viewOf(row, false));
  const categories = "categories" in board ? categoriesOf(board.categories) : undefined;
  /** @type {(row: SwitchDot) => DotRow} */
  const dotOf = (row) => {
    const before = seen[`category ${row.key}`];
    const at = before === undefined || before.on === row.on ? (before?.at ?? -Infinity) : now;
    next[`category ${row.key}`] = { on: row.on, at };
    return { text: row.name, on: row.on, flipped: now - at < flipShownMs };
  };
  const blockRows = Math.max(roomyRows, Math.ceil(((categories?.length ?? 0) + 1) / blockColumns));
  const blocks = categories?.map((category) => blockOf(category.name, category.rows.map(dotOf), 1, blockRows, false)) ?? [];
  const every = categories?.flatMap((category) => category.rows) ?? [];
  const hubFit = panelFit(hubRows);
  const jarvisFit = panelFit(jarvisRows);
  return {
    view: {
      panels: [
        { id: "hub", title: "The hub", count: countOf([...hub.rows, ...hand.rows]), rows: hubFit.rows, empty: "", more: hubFit.more },
        { id: "jarvis", title: "Jarvis", count: jarvis.rows.length === 0 ? "" : countOf(jarvis.rows), rows: jarvisFit.rows, empty: jarvis.rows.length === 0 ? "Jarvis hasn't told the hub his switches. He does every 5 minutes while he runs with JARVIS_HUB_TOOLS on." : "", more: jarvisFit.more },
      ],
      how: howWords(board.flipping, hand.rows.length),
      said: categories === undefined ? (hubFit.more === "" && jarvisFit.more === "" ? "Every switch, and whether it's on" : "As many switches as fit, and whether each is on") : categories === null ? "The list by category can't be drawn, so these are the main switches only" : `${every.filter((row) => row.on).length} of ${every.length} of the hub's switches on${jarvis.rows.length === 0 ? "" : ` · ${jarvis.rows.filter((row) => row.on).length} of ${jarvis.rows.length} of Jarvis's`}`,
      ...(categories === undefined || categories === null ? {} : { how: howWordsByCategory(board.flipping, hub.rows.length, "phone" in board && board.phone === true), rows: blockRows, blocks: [...blocks, blockOf("Jarvis", jarvisRows.map((row) => ({ text: row.label, on: row.on, flipped: row.flipped })), blockColumns - (blocks.length % blockColumns), blockRows, true)] }),
    },
    seen: next,
  };
}
