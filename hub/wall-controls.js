// @ts-check

/**
 * @typedef {{ left: number, top: number, width: number, height: number }} Box
 * @typedef {{ kind: string, key: string, box: Box }} Target
 * @typedef {{ kind: string, key: string }} Spot
 * @typedef {"up" | "down" | "left" | "right"} Way
 * @typedef {Way | "choose" | "back" | "more" | "all" | "menu" | "buttons" | "lb" | "rb" | "used"} StepDo
 * @typedef {{ n: number, do: StepDo, agoMs: number, name?: string, away?: true }} Step
 * @typedef {{ kind: string, buttons: Record<string, { press?: string, hold?: string }>, names?: Record<string, string> }} By
 * @typedef {{ boot: string, n: number, lead: boolean, steps?: Step[], by?: By | null, ask?: { id: string, can: boolean } }} ControlsView
 * @typedef {{ open: string } | { home: true } | { run: string, with?: string | number }} MenuDo
 * @typedef {{ id: string, title: string, do: MenuDo, group?: string, tone?: string, star?: true }} MenuItem
 * @typedef {{ id: string, title: string, tone: string, items: MenuItem[] }} MenuSection
 * @typedef {{ sections: MenuSection[] }} Menu
 * @typedef {{ line?: string, go?: string, thumb?: string, band?: number, need?: boolean, tail?: boolean, tone?: string }} RowMore
 * @typedef {RowMore & ({ kind: "item", id: string, title: string, tone: string, item: MenuItem } | { kind: "section", id: string, title: string, tone: string } | { kind: "heading", id: string, title: string } | { kind: "act", id: string, title: string, tone: string, act: string } | { kind: "note", id: string, title: string })} Row
 */

export const ways = /** @type {const} */ (["up", "down", "left", "right"]);
export const stepDos = /** @type {const} */ ([...ways, "choose", "back", "more", "all", "menu", "buttons", "lb", "rb", "used"]);
export const stripMs = 5_000;
export const litMs = 60_000;
export const sayMs = 3_000;
export const rememberMs = 60_000;
export const mostRemembered = 24;
export const mostSaid = 110;
export const mostLit = 40;

/** @param {() => number} [random] @returns {string} */
export function newScreenId(random = Math.random) {
  return Array.from({ length: 12 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(random() * 36)]).join("");
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** @param {unknown} value @returns {boolean} */
function isCount(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/** @param {unknown} value @param {number} most @returns {value is string} */
function words(value, most) {
  return typeof value === "string" && value.length <= most;
}

/** @param {unknown} value @returns {value is Step} */
function isStep(value) {
  return isObject(value) && isCount(value.n) && isCount(value.agoMs) && /** @type {readonly unknown[]} */ (stepDos).includes(value.do) && (value.name === undefined || words(value.name, 80)) && (value.away === undefined || value.away === true);
}

/** @param {unknown} value @returns {value is By} */
export function isBy(value) {
  if (!isObject(value) || !words(value.kind, 20) || !isObject(value.buttons)) return false;
  if (value.names !== undefined && (!isObject(value.names) || !Object.values(value.names).every((name) => words(name, 80)))) return false;
  return Object.values(value.buttons).every((set) => isObject(set) && [set.press, set.hold].every((move) => move === undefined || words(move, 32)));
}

/** @param {unknown} value @returns {value is ControlsView} */
export function isControls(value) {
  if (!isObject(value) || !words(value.boot, 16) || !isCount(value.n) || typeof value.lead !== "boolean") return false;
  if (value.steps !== undefined && !(Array.isArray(value.steps) && value.steps.length <= 32 && value.steps.every(isStep))) return false;
  if (value.by !== undefined && value.by !== null && !isBy(value.by)) return false;
  return value.ask === undefined || (isObject(value.ask) && words(value.ask.id, 16) && typeof value.ask.can === "boolean");
}

/** @param {unknown} value @returns {value is Menu} */
export function isMenu(value) {
  const fits = (/** @type {unknown} */ item) => isObject(item) && words(item.id, 40) && words(item.title, 60) && isObject(item.do) && (words(item.do.open, 20) || item.do.home === true || words(item.do.run, 32)) && (item.group === undefined || words(item.group, 40));
  return isObject(value) && Array.isArray(value.sections) && value.sections.length <= 12 && value.sections.every((one) => isObject(one) && words(one.id, 20) && words(one.title, 40) && words(one.tone, 20) && Array.isArray(one.items) && one.items.length <= 60 && one.items.every(fits));
}

/**
 * @param {{ boot: string, n: number } | null} seen
 * @param {ControlsView} view
 * @returns {Step[]}
 */
export function freshSteps(seen, view) {
  if (seen === null || seen.boot !== view.boot || !view.lead) return [];
  return (view.steps ?? []).filter((one) => one.n > seen.n).sort((a, b) => a.n - b.n);
}

/** @param {Spot | null} a @param {Spot | null} b @returns {boolean} */
export function sameSpot(a, b) {
  return a !== null && b !== null && a.kind === b.kind && a.key === b.key;
}

/** @param {Target[]} list @param {Spot | null} spot @returns {Target | null} */
export function targetOf(list, spot) {
  return list.find((one) => sameSpot(one, spot)) ?? null;
}

const least = 4;
const sideCost = 2.6;
const middleCost = 0.18;
const notInLine = 400;

/**
 * @param {Target[]} list
 * @param {Target} at
 * @param {Way} way
 * @returns {Target | null}
 */
export function nearest(list, at, way) {
  const across = way === "left" || way === "right";
  const ahead = way === "right" || way === "down" ? 1 : -1;
  const span = (/** @type {Box} */ box, /** @type {boolean} */ along) => (along === across ? [box.left, box.left + box.width] : [box.top, box.top + box.height]);
  const [from, to] = span(at.box, true);
  const [sideFrom, sideTo] = span(at.box, false);
  /** @type {{ one: Target, cost: number } | null} */
  let best = null;
  for (const one of list) {
    if (one === at || sameSpot(one, at)) continue;
    const [a, b] = span(one.box, true);
    const [c, d] = span(one.box, false);
    const moved = ((a + b) / 2 - (from + to) / 2) * ahead;
    if (moved < least) continue;
    const gap = Math.max(0, ahead === 1 ? a - to : from - b);
    const over = ahead === 1 ? to - a : b - from;
    const aside = Math.max(0, c - sideTo, sideFrom - d);
    const middles = Math.abs((c + d) / 2 - (sideFrom + sideTo) / 2);
    if (aside > 0 && over > Math.min(b - a, to - from) * 0.6) continue;
    const cost = gap + Math.max(0, over - Math.min(b - a, to - from) / 2) * 0.3 + (aside > 0 ? notInLine + aside * sideCost : 0) + middles * middleCost + moved * 0.05;
    if (best === null || cost < best.cost) best = { one, cost };
  }
  return best?.one ?? null;
}

/**
 * @param {Target[]} list
 * @param {Box} box
 * @returns {Target | null}
 */
export function closest(list, box) {
  const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
  const far = (/** @type {Target} */ one) => Math.hypot(one.box.left + one.box.width / 2 - x, one.box.top + one.box.height / 2 - y);
  return list.reduce((/** @type {Target | null} */ best, one) => (best === null || far(one) < far(best) ? one : best), null);
}

/**
 * @param {Target[]} list
 * @param {{ tab: string | null, tabs: number }} page
 * @returns {Target | null}
 */
export function firstSpot(list, page) {
  const tab = page.tabs > 1 ? list.find((one) => one.kind === "tab" && one.key === page.tab) : undefined;
  return tab ?? list.find((one) => one.kind !== "tab" && one.kind !== "more") ?? list.find((one) => one.kind === "more") ?? list.find((one) => one.kind === "tab") ?? null;
}

/** @type {Record<string, string>} */
export const glyphs = { a: "A", b: "B", x: "X", y: "Y", lb: "LB", rb: "RB", lt: "LT", rt: "RT", view: "View", menu: "Menu", xbox: "Xbox", share: "Share", ls: "Left stick press", rs: "Right stick press", press: "Stick press", up: "Up", down: "Down", left: "Left", right: "Right", z: "Z", c: "C" };
const glyphOrder = ["a", "b", "x", "y", "menu", "view", "xbox", "lb", "rb", "lt", "rt", "press", "share", "ls", "rs", "z", "c"];
/** @type {By} */
export const usualBy = { kind: "pad", buttons: { a: { press: "pick" }, b: { press: "close", hold: "home" }, x: { press: "tell-me-more" }, y: { press: "all-of-it" }, menu: { press: "menu" }, view: { press: "what-buttons-do" } } };

/** @param {By} by @param {string[]} moves @returns {string | null} */
export function buttonFor(by, moves) {
  const names = [...glyphOrder, ...Object.keys(by.buttons)];
  const found = names.find((name) => moves.includes(by.buttons[name]?.press ?? ""));
  return found === undefined ? null : (glyphs[found] ?? null);
}

/** @typedef {{ glyph: string, label: string }} Hint */

/**
 * @param {{ device: "pad" | "remote" | "touch", by: By | null, choose: string | null, back: string | null, more: string | null, all: boolean, menu: boolean }} at
 * @returns {Hint[]}
 */
export function hintsFor(at) {
  if (at.device === "remote") return [...(at.choose === null ? [] : [{ glyph: "OK", label: at.choose }]), ...(at.back === null ? [] : [{ glyph: "Back", label: at.back }]), ...(at.menu ? [{ glyph: "◀", label: "Menu, from the left edge" }] : [])];
  if (at.device === "touch") return [...(at.choose === null ? [] : [{ glyph: "Tap", label: at.choose }]), ...(at.back === null ? [] : [{ glyph: "Back", label: at.back }])];
  const by = at.by ?? usualBy;
  /** @type {[string[], string | null][]} */
  const wanted = [[["pick"], at.choose], [["close", "menu-close"], at.back], [["tell-me-more"], at.more], [["all-of-it"], at.all ? "More" : null], [["menu"], at.menu ? "Menu" : null]];
  return wanted.flatMap(([moves, label]) => {
    const glyph = label === null ? null : buttonFor(by, moves);
    return glyph === null || label === null ? [] : [{ glyph: glyph === "Menu" ? "☰" : glyph, label }];
  });
}

/** @type {[string, string][]} */
const steering = [["dpad", "D-pad"], ["stick", "Left stick"], ["rstick", "Right stick"]];

/**
 * @param {By} by
 * @param {(move: string) => string | null} says
 * @returns {{ glyph: string, says: string }[]}
 */
export function buttonLines(by, says) {
  /** @type {{ glyph: string, says: string }[]} */
  const lines = [];
  const name = (/** @type {string | undefined} */ move) => (move === undefined ? null : (says(move) ?? by.names?.[move] ?? null));
  /** @type {{ names: string[], says: string }[]} */
  const sticks = [];
  for (const [part, title] of steering) {
    const each = ways.map((way) => name(by.buttons[`${part}-${way}`]?.press));
    const steers = ways.every((way) => by.buttons[`${part}-${way}`]?.press === `menu-${way}`);
    if (!steers && each.every((one) => one === null)) continue;
    const text = steers ? "Move the highlight" : ways.flatMap((way, i) => (each[i] === null ? [] : [`${glyphs[way]}: ${each[i]}`])).join(". ");
    const same = sticks.find((one) => one.says === text);
    if (same !== undefined) same.names.push(title);
    else sticks.push({ names: [title], says: text });
  }
  for (const one of sticks) lines.push({ glyph: one.names.join(" or "), says: one.says });
  if (by.buttons.up !== undefined && ways.every((way) => by.buttons[way]?.press === `menu-${way}`)) lines.push({ glyph: "Stick", says: "Move the highlight" });
  for (const button of glyphOrder) {
    const set = by.buttons[button];
    if (set === undefined) continue;
    const press = name(set.press);
    const hold = set.hold === set.press ? null : name(set.hold);
    const text = [press, hold === null ? null : press === null ? `Held: ${hold}` : `held, ${hold.charAt(0).toLowerCase()}${hold.slice(1)}`].filter((one) => one !== null).join("; ");
    if (text !== "") lines.push({ glyph: button === "menu" ? "☰" : glyphs[button], says: text });
  }
  return lines;
}

/**
 * @param {Menu} menu
 * @param {string | null} section
 * @returns {Row[]}
 */
export function menuRows(menu, section) {
  if (section === null) {
    return menu.sections.flatMap((one) => {
      if (one.id !== "favourites") return [/** @type {Row} */ ({ kind: "section", id: one.id, title: one.title, tone: one.tone })];
      return one.items.map((item) => /** @type {Row} */ ({ kind: "item", id: item.id, title: item.title, tone: item.tone ?? one.tone, item }));
    });
  }
  const open = menu.sections.find((one) => one.id === section);
  if (open === undefined) return [];
  let group = "";
  return open.items.flatMap((item) => {
    const row = /** @type {Row} */ ({ kind: "item", id: item.id, title: item.title, tone: item.tone ?? open.tone, item });
    const alone = item.group === item.title && open.items.filter((one) => one.group === item.group).length === 1;
    if (item.group === undefined || item.group === group || alone) return [row];
    group = item.group;
    return [/** @type {Row} */ ({ kind: "heading", id: `group-${group}`, title: group }), row];
  });
}

/** @param {Row} row @returns {boolean} */
export function canPick(row) {
  return row.kind === "item" || row.kind === "section" || row.kind === "act";
}

/**
 * @param {Row[]} rows
 * @param {string | null} at
 * @param {1 | -1} way
 * @returns {string | null}
 */
export function rowBeside(rows, at, way) {
  const list = rows.filter(canPick);
  if (list.length === 0) return null;
  const here = list.findIndex((one) => one.id === at);
  if (here === -1) return list[0].id;
  return list[(here + way + list.length) % list.length].id;
}

/**
 * @param {number} at
 * @param {number} high
 * @param {number} room
 * @param {number} all
 * @param {number} now
 * @returns {number}
 */
export function scrolledTo(at, high, room, all, now) {
  const most = Math.max(0, all - room);
  const margin = high;
  let next = now;
  if (at - margin < next) next = at - margin;
  if (at + high + margin > next + room) next = at + high + margin - room;
  return Math.max(0, Math.min(most, next));
}

/** @type {Record<string, Way | "choose" | "back" | "menu" | "all" | "more" | "buttons">} */
export const remoteKeys = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Enter: "choose", Escape: "back", Backspace: "back", GoBack: "back", BrowserBack: "back", XF86Back: "back", ContextMenu: "menu", ColorF0Red: "menu", ColorF1Green: "more", ColorF2Yellow: "all", ColorF3Blue: "buttons" };

/** @type {Record<number, "back" | "menu" | "more" | "all" | "buttons">} */
export const remoteCodes = { 461: "back", 10009: "back", 403: "menu", 404: "more", 405: "all", 406: "buttons" };

/**
 * @param {string} screen
 * @param {{ step: number | null, usedMs: number | null, drawer: string | null, on: string | null, ask: string | null, lit?: Lit | null, places?: boolean }} tells
 * @param {boolean} hidden
 * @returns {string}
 */
export function screenQuery(screen, tells, hidden) {
  return `&screen=${screen}${tells.step === null ? "" : `&step=${tells.step}`}${hidden ? "&hidden=yes" : ""}${tells.usedMs === null ? "" : `&used=${tells.usedMs}`}${tells.drawer === null ? "" : `&drawer=${tells.drawer}`}${tells.on === null ? "" : `&on=${encodeURIComponent(tells.on)}`}${tells.ask === null ? "" : `&ask=${tells.ask}`}${litQuery(tells.lit ?? null)}${tells.places === true ? "&places=yes" : ""}`;
}

/** @typedef {{ words: string } | { page: string }} Lit */

/** @param {Lit | null} lit @returns {string} */
export function litQuery(lit) {
  if (lit === null) return "";
  return "page" in lit ? `&litpage=${lit.page}` : `&lit=${encodeURIComponent([...lit.words].slice(0, mostLit).join(""))}`;
}

/** @param {string} text @returns {string} */
export function saidShort(text) {
  const plain = text.replace(/\s+/g, " ").trim();
  return plain.length <= mostSaid ? plain : `${plain.slice(0, mostSaid - 1).trimEnd()}…`;
}

/** @typedef {"hub" | "pad" | "remote"} PressedOn */
export const twiceMs = 700;
export const keysTwiceMs = 200;

/** @param {() => number} now */
export function createHeardTwice(now) {
  /** @type {{ on: PressedOn, what: string, at: number }[]} */
  let heard = [];
  /** @type {[PressedOn, PressedOn, number][]} */
  const pairs = [["pad", "hub", twiceMs], ["hub", "pad", twiceMs], ["pad", "remote", keysTwiceMs], ["remote", "pad", keysTwiceMs]];
  /** @param {PressedOn} on @param {string} what @returns {boolean} */
  return (on, what) => {
    const at = now();
    heard = heard.filter((one) => at - one.at <= twiceMs);
    const same = heard.findIndex((one) => one.what === what && pairs.some(([mine, other, ms]) => mine === on && other === one.on && at - one.at <= ms));
    if (same !== -1) {
      heard.splice(same, 1);
      return true;
    }
    heard.push({ on, what, at });
    return false;
  };
}
