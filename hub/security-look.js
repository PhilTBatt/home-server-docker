// @ts-check

/**
 * @typedef {{ name: string, date: string, daysLeft: number, overdue: boolean, note: string | null }} Expiring
 * @typedef {{ locked: boolean, pinSet: boolean }} Locked
 * @typedef {{ lock: Locked | "off" | "unread" | null, logins: number | "off" | "unread" | null, expiring: Expiring[] | "off" | "unread" | "guest" | null }} SecuritySeen
 * @typedef {"plain" | "soon" | "look"} Tone
 * @typedef {{ words: string, tone: Tone, for: "logins" | "expiring" | "pin" }} Fact
 * @typedef {{ title: string, look: boolean, facts: Fact[], lock: "locked" | "open" | "unknown", logins: number, left: { share: number, tone: Tone } | null }} Glance
 */

export const soonDays = 30;
export const nowDays = 7;
export const mostDots = 8;
const yearDays = 365;
const svgSpace = "http://www.w3.org/2000/svg";
const dayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

/** @returns {SecuritySeen} */
export const nothingSeen = () => ({ lock: null, logins: null, expiring: null });

/**
 * @param {{ daysLeft: number, overdue: boolean }} item
 * @returns {string}
 */
export function leftWords({ daysLeft, overdue }) {
  const days = Math.abs(daysLeft);
  const words = `${days} ${days === 1 ? "day" : "days"}`;
  return overdue ? `${words} overdue` : daysLeft === 0 ? "expires today" : `${words} left`;
}

/**
 * @param {{ daysLeft: number, overdue: boolean }} item
 * @returns {Tone}
 */
export function leftTone({ daysLeft, overdue }) {
  return overdue || daysLeft <= nowDays ? "look" : daysLeft <= soonDays ? "soon" : "plain";
}

/**
 * @param {Expiring[]} items
 * @returns {Expiring[]}
 */
export const soonestFirst = (items) => [...items].sort((a, b) => a.daysLeft - b.daysLeft);

/**
 * @param {SecuritySeen} seen
 * @returns {Glance | null}
 */
export function securityGlance(seen) {
  /** @type {Fact[]} */
  const facts = [];
  if (seen.logins === "unread") facts.push({ words: "Couldn't read who's logged in", tone: "look", for: "logins" });
  else if (typeof seen.logins === "number") facts.push({ words: `${seen.logins} ${seen.logins === 1 ? "device" : "devices"} logged in`, tone: "plain", for: "logins" });
  const soonest = Array.isArray(seen.expiring) ? soonestFirst(seen.expiring)[0] : undefined;
  if (seen.expiring === "unread") facts.push({ words: "Couldn't read what's expiring", tone: "look", for: "expiring" });
  else if (soonest !== undefined) facts.push({ words: `${soonest.name}, ${leftWords(soonest)}`, tone: leftTone(soonest), for: "expiring" });
  const view = typeof seen.lock === "object" ? seen.lock : null;
  if (view !== null) facts.push(view.pinSet ? { words: "Undo PIN set", tone: "plain", for: "pin" } : { words: "No undo PIN set", tone: "soon", for: "pin" });
  const says = view !== null ? (view.locked ? "Locked down" : "Running normally") : seen.lock === "unread" ? "Couldn't read the lockdown" : seen.lock === null ? "Checking" : null;
  const title = says ?? facts.shift()?.words;
  if (title === undefined) return null;
  return {
    title,
    look: view?.locked === true || seen.lock === "unread",
    facts,
    lock: view === null ? "unknown" : view.locked ? "locked" : "open",
    logins: typeof seen.logins === "number" ? Math.min(mostDots, seen.logins) : 0,
    left: soonest === undefined ? null : { share: soonest.overdue ? 1 : Math.min(1, Math.max(0.03, soonest.daysLeft / yearDays)), tone: leftTone(soonest) },
  };
}

/**
 * @param {string} name
 * @param {Record<string, string | number>} more
 * @returns {SVGElement}
 */
function shape(name, more) {
  const one = document.createElementNS(svgSpace, name);
  for (const [key, value] of Object.entries(more)) one.setAttribute(key, String(value));
  return /** @type {SVGElement} */ (one);
}

/**
 * @param {Glance} glance
 * @returns {SVGElement}
 */
export function glancePicture(glance) {
  const svg = shape("svg", { width: 104, height: 104, viewBox: "0 0 104 104", class: `security-picture security-${glance.lock}`, "aria-hidden": "true" });
  const around = 2 * Math.PI * 47;
  svg.append(shape("circle", { cx: 52, cy: 52, r: 47, class: "security-ring" }));
  if (glance.left !== null) svg.append(shape("circle", { cx: 52, cy: 52, r: 47, transform: "rotate(-90 52 52)", "stroke-dasharray": `${(around * glance.left.share).toFixed(1)} ${around.toFixed(1)}`, class: `security-left security-left-${glance.left.tone}` }));
  svg.append(shape("path", { d: "M52 23 30 31v18c0 14 9.5 25 22 30 12.5-5 22-16 22-30V31z", class: "security-shield" }));
  if (glance.lock === "locked") svg.append(shape("path", { d: "M45 48v-5a7 7 0 0 1 14 0v5", class: "security-shackle" }), shape("rect", { x: 41, y: 48, width: 22, height: 16, rx: 3, class: "security-lock" }));
  else svg.append(shape("path", { d: glance.lock === "open" ? "M41 50 52 40l11 10M44 48v14h16V48" : "M45 51h14", class: "security-house" }));
  for (let i = 0; i < glance.logins; i++) {
    const at = Math.PI / 2 + (i - (glance.logins - 1) / 2) * 0.32;
    svg.append(shape("circle", { cx: (52 + 36 * Math.cos(at)).toFixed(1), cy: (52 + 36 * Math.sin(at)).toFixed(1), r: 3.6, class: "security-dot" }));
  }
  return svg;
}

/**
 * @param {string} tag
 * @param {string} name
 * @param {string} text
 * @returns {HTMLElement}
 */
function made(tag, name, text) {
  const one = document.createElement(tag);
  one.className = name;
  one.textContent = text;
  return one;
}

/**
 * @param {HTMLElement} box
 * @param {SecuritySeen} seen
 */
export function drawGlance(box, seen) {
  const glance = securityGlance(seen);
  box.hidden = glance === null;
  if (glance === null) return;
  const words = made("div", "security-words", "");
  const list = made("ul", "security-facts", "");
  list.append(...glance.facts.map((fact) => made("li", `security-fact security-fact-${fact.for} security-is-${fact.tone}`, fact.words)));
  words.append(made("h2", glance.look ? "security-look" : "", glance.title), list);
  box.replaceChildren(glancePicture(glance), words);
}

/** @type {WeakMap<HTMLElement, string>} */
const drawn = new WeakMap();

/**
 * @param {HTMLElement} list
 * @param {Expiring[]} items
 */
export function drawExpiring(list, items) {
  const key = JSON.stringify(items);
  if (drawn.get(list) === key && list.children.length > 0) return;
  drawn.set(list, key);
  const before = new Map([...list.querySelectorAll("details")].map((one) => [one.querySelector(".fold-name")?.textContent, one.open]));
  list.replaceChildren(...soonestFirst(items).map((item) => {
    const row = document.createElement("li");
    const fold = /** @type {HTMLDetailsElement} */ (made("details", "fold security-item", ""));
    const summary = document.createElement("summary");
    const name = made("span", "fold-words", "");
    name.append(made("span", "fold-name", item.name));
    summary.append(name, made("span", `security-days security-is-${leftTone(item)}`, leftWords(item)));
    fold.open = before.get(item.name) ?? (item.note !== null && leftTone(item) === "look");
    fold.append(summary, made("p", "small", `${item.overdue ? "Expired" : "Expires"} ${dayWords.format(new Date(`${item.date}T00:00:00Z`))}.${item.note === null ? "" : ` ${item.note}`}`));
    row.append(fold);
    return row;
  }));
}

/**
 * @param {HTMLElement} list
 * @param {string} words
 */
export function sayExpiring(list, words) {
  drawn.delete(list);
  list.replaceChildren(made("li", "security-none", words));
}
