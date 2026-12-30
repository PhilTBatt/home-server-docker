// @ts-check

/**
 * @typedef {{ move: string, with?: string | number }} Ref
 * @typedef {{ press?: Ref, hold?: Ref, turn?: Ref }} ButtonSet
 * @typedef {{ id: string, group: "face" | "shoulders" | "sticks" | "middle" | "other", buttons: string[] }} Cell
 */

const sides = /** @type {const} */ (["up", "down", "left", "right"]);
const sticks = /** @type {{ id: string, name: string, at: string, press: string }[]} */ ([
  { id: "stick", name: "Left stick", at: "stick-", press: "ls" },
  { id: "rstick", name: "Right stick", at: "rstick-", press: "rs" },
  { id: "dpad", name: "D-pad", at: "dpad-", press: "" },
  { id: "joystick", name: "Joystick", at: "", press: "press" },
]);
const shortNames = /** @type {Record<string, string>} */ ({ view: "View", menu: "Menu", share: "Share" });
const fixed = /** @type {[Cell["group"], string[]][]} */ ([["face", ["a", "b", "x", "y"]], ["shoulders", ["lb", "rb", "lt", "rt"]]]);
const middle = ["xbox", "view", "menu", "share"];
const steers = /** @type {const} */ ({
  "Move the highlight": ["menu-up", "menu-down", "menu-left", "menu-right"],
  "Turn the page": ["", "", "previous-page", "next-page"],
});

/**
 * @param {readonly string[]} names
 * @returns {Cell[]}
 */
export function cellsOf(names) {
  const left = new Set(names);
  /** @type {Cell[]} */
  const cells = [];
  const take = (/** @type {string} */ id, /** @type {Cell["group"]} */ group, /** @type {string[]} */ buttons) => {
    for (const one of buttons) left.delete(one);
    cells.push({ id, group, buttons });
  };
  const singles = (/** @type {Cell["group"]} */ group, /** @type {string[]} */ ids) => {
    for (const id of ids) if (left.has(id)) take(id, group, [id]);
  };
  for (const [group, ids] of fixed) singles(group, ids);
  for (const { id, at, press } of sticks) {
    const ways = sides.map((side) => `${at}${side}`).filter((one) => left.has(one));
    if (ways.length > 1) take(id, "sticks", left.has(press) ? [...ways, press] : ways);
  }
  singles("sticks", ["ls", "rs"]);
  singles("middle", middle);
  for (const id of [...left]) take(id, "other", [id]);
  return cells;
}

/**
 * @param {string} button
 * @returns {string}
 */
export function wayOf(button) {
  if (["ls", "rs", "press"].includes(button)) return "Press in";
  const side = button.split("-").at(-1) ?? "";
  return `${side.slice(0, 1).toUpperCase()}${side.slice(1)}`;
}

/**
 * @param {string} button
 * @returns {string}
 */
export function capOf(button) {
  if (/^(?:[abxy]|[lr][bt])$/.test(button)) return button.toUpperCase();
  const key = /^key-([0-9a-d]|star|hash)$/.exec(button)?.[1];
  return key === "star" ? "*" : key === "hash" ? "#" : (key?.toUpperCase() ?? "");
}

/**
 * @param {Cell} cell
 * @param {string} full
 * @returns {string}
 */
export const cellName = (cell, full) => (cell.buttons.length > 1 ? sticks.find((one) => one.id === cell.id)?.name : shortNames[cell.id]) ?? full;

const isSet = (/** @type {ButtonSet | undefined} */ set) => [set?.press, set?.hold, set?.turn].some((ref) => ref !== undefined);

/**
 * @param {Cell} cell
 * @param {Record<string, ButtonSet>} sets
 * @param {(set: ButtonSet | undefined) => string} words
 * @param {(ref: Ref) => string} say
 * @returns {string[]}
 */
export function cellSays(cell, sets, words, say) {
  if (cell.buttons.length === 1) {
    const set = sets[cell.buttons[0]];
    if (set?.turn !== undefined || !isSet(set)) return [words(set)];
    const [press, hold] = [set?.press, set?.hold].map((ref) => (ref === undefined ? "" : say(ref)));
    return [...(press === "" ? [] : [press]), ...(hold === "" || hold === press ? [] : [`Held: ${hold}`])];
  }
  const ways = cell.buttons.filter((one) => wayOf(one) !== "Press in");
  const pressIn = cell.buttons.find((one) => !ways.includes(one));
  const plain = ways.every((one) => sets[one]?.hold === undefined && sets[one]?.turn === undefined);
  const moves = ways.map((one) => sets[one]?.press?.move ?? "");
  const usual = plain && ways.length === sides.length ? Object.entries(steers).find(([, steer]) => steer.every((move, at) => move === moves[at]))?.[0] : undefined;
  const doing = ways.filter((one) => isSet(sets[one]));
  const things = [...new Set(doing.map((one) => words(sets[one])))];
  const all = usual ?? (things.length === 0 ? words(undefined) : things.length > 1 ? `${things.length} things` : doing.length === ways.length ? things[0] : `${doing.map((one, at) => (at === 0 ? wayOf(one) : wayOf(one).toLowerCase())).join(" and ")}: ${things[0]}`);
  const pressed = pressIn !== undefined && isSet(sets[pressIn]) ? `Pressed in: ${words(sets[pressIn])}` : null;
  if (pressed === null) return [all];
  return things.length === 0 ? [pressed] : [all, pressed];
}
