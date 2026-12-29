// @ts-check
import { applyTap, cardKey, cardView, guestDrops, newCardState, phoneSizes, readPhoneCards, sentNote, valueSize } from "./canvas-card.js";

/**
 * @typedef {import("./canvas-card.js").ShownCard} ShownCard
 * @typedef {import("./canvas-card.js").CardState} CardState
 * @typedef {import("./canvas-card.js").CardView} CardView
 * @typedef {import("./canvas-card.js").PartView} PartView
 * @typedef {import("./canvas-card.js").Tap} Tap
 * @typedef {{ tag: string, class?: string, text?: string, svg?: true, attrs?: Record<string, string>, tap?: Tap, children?: Node[] }} Node
 * @typedef {{ createElement(tag: string): HTMLElement, createElementNS(space: string, tag: string): Element }} Maker
 */

export const svgSpace = "http://www.w3.org/2000/svg";

/**
 * @param {string} tag
 * @param {string} className
 * @param {string} [text]
 * @returns {Node}
 */
function el(tag, className, text) {
  return text === undefined ? { tag, class: className } : { tag, class: className, text };
}

/**
 * @param {string} tag
 * @param {string} className
 * @param {Node[]} children
 * @returns {Node}
 */
function box(tag, className, children) {
  return { tag, class: className, children };
}

/**
 * @param {string} className
 * @param {string[]} lines
 * @returns {Node}
 */
function lines(className, lines) {
  return box("p", className, lines.map((line) => el("span", "cv-line", line)));
}

/**
 * @param {import("./canvas-card.js").ChartView} chart
 * @returns {Node}
 */
function chartNode(chart) {
  /** @type {(tag: string, attrs: Record<string, string | number>, text?: string) => Node} */
  const shape = (tag, attrs, text) => ({ tag, svg: true, attrs: Object.fromEntries(Object.entries(attrs).map(([key, value]) => [key, String(value)])), ...(text === undefined ? {} : { text }) });
  const font = String(chart.font);
  /** @type {Node[]} */
  const marks = [
    ...chart.grid.flatMap((tick) => [shape("line", { class: "cv-grid", x1: chart.plot.left, x2: chart.plot.right, y1: tick.y, y2: tick.y }), shape("text", { class: "cv-axis", x: tick.x, y: tick.y, "text-anchor": "end", "dominant-baseline": "middle", "font-size": font }, tick.text)]),
    ...(chart.unit === "" ? [] : [shape("text", { class: "cv-axis", x: chart.plot.left + 6, y: chart.font * 0.8, "font-size": font }, chart.unit)]),
    ...chart.series.map((series) => ({ tag: "g", svg: /** @type {const} */ (true), attrs: { class: `cv-series cv-${series.tone}` }, children: [...series.bars.map((bar) => shape("rect", { class: "cv-bar", x: bar.x, y: bar.y, width: bar.width, height: bar.height, rx: 3 })), ...series.paths.map((path) => shape("path", { class: "cv-path", d: path })), ...series.dots.map((dot) => shape("circle", { class: "cv-dot", cx: dot.x, cy: dot.y, r: 3 }))] })),
    ...chart.xLabels.map((label) => shape("text", { class: "cv-axis", x: label.x, y: label.y, "text-anchor": "middle", "font-size": font }, label.text)),
  ];
  return box("figure", `cv-chart cv-${chart.chart}`, [
    { tag: "svg", svg: true, attrs: { class: "cv-svg", viewBox: `0 0 ${chart.width} ${chart.height}`, role: "img", "aria-label": `A ${chart.chart} chart` }, children: marks },
    ...(chart.legend.length === 0 ? [] : [box("div", "cv-legend", chart.legend.map((entry) => box("span", `cv-key cv-${entry.tone}`, [el("span", "cv-swatch"), el("span", "cv-key-name", entry.name)])))]),
    ...(chart.note === "" ? [] : [el("figcaption", "cv-chart-note", chart.note)]),
  ]);
}

/**
 * @param {string} className
 * @param {string} label
 * @param {Tap} tap
 * @returns {Node}
 */
function button(className, label, tap) {
  return { tag: "button", class: className, text: label, attrs: { type: "button" }, tap };
}

/**
 * @param {PartView} part
 * @returns {Node}
 */
export function partNode(part) {
  switch (part.type) {
    case "heading":
      return el("h4", "cv-heading", part.text);
    case "text":
      return lines("cv-text", part.lines);
    case "note":
      return lines("cv-note", part.lines);
    case "number":
      return box("div", `cv-number cv-${part.tone}`, [
        box("div", "cv-number-row", [el("span", `cv-value ${valueSize(part.value)}`.trim(), part.value), ...(part.unit === "" ? [] : [el("span", "cv-unit", part.unit)]), ...(part.arrow === "" && part.change === "" ? [] : [el("span", "cv-change", `${part.arrow} ${part.change}`.trim())])]),
        el("span", "cv-label", part.label),
        ...(part.changeLabel === "" ? [] : [el("span", "cv-change-label", part.changeLabel)]),
        ...(part.note === "" ? [] : [el("span", "cv-number-note", part.note)]),
      ]);
    case "list":
      return box("div", "cv-list-part", [box(part.ordered ? "ol" : "ul", "cv-list", part.items.map((item) => el("li", "cv-item", item))), ...(part.more === "" ? [] : [el("p", "cv-more", part.more)])]);
    case "table":
      return box("div", "cv-table-part", [
        box("table", "cv-table", [box("thead", "", [box("tr", "", part.columns.map((column) => el("th", "cv-th", column)))]), box("tbody", "", part.rows.map((row) => box("tr", "", row.map((cell) => el("td", cell === "" ? "cv-td cv-empty" : "cv-td", cell)))))]),
        ...(part.more === "" ? [] : [el("p", "cv-more", part.more)]),
      ]);
    case "chart":
      return chartNode(part);
    case "timer":
      return box("div", part.done ? "cv-timer cv-done" : "cv-timer", [el("span", "cv-timer-label", part.label), el("span", "cv-clock", part.done ? part.doneText : part.clock)]);
    case "checklist":
      return box("div", "cv-checklist-part", [box("ul", "cv-checklist", part.items.map((item) => box("li", "cv-check-row", [{ ...button(item.done ? "cv-check cv-ticked" : "cv-check", "", { kind: "tick", item: item.id }), text: undefined, attrs: { type: "button", "aria-pressed": item.done ? "true" : "false" }, children: [el("span", "cv-box", item.done ? "✓" : ""), el("span", "cv-check-text", item.text)] }]))), ...(part.more === "" ? [] : [el("p", "cv-more", part.more)])]);
    case "quiz":
      return box("div", "cv-quiz", [
        box("div", "cv-quiz-top", [el("span", "cv-quiz-count", part.count), ...(part.summary === "" ? [] : [el("span", "cv-summary", part.summary)]), ...(part.next === "" ? [] : [button("cv-action", part.next, { kind: "next-question" })])]),
        lines("cv-question", part.question),
        part.answered ? box("div", `cv-result cv-${part.tone}`, [el("p", "cv-verdict", part.verdict), ...(part.feedback.length === 0 ? [] : [lines("cv-feedback", part.feedback)]), lines("cv-explain", part.explain)]) : box("div", "cv-options", part.options.map((option, at) => button("cv-option", option.text, { kind: "pick", choice: at }))),
      ]);
    case "buttons":
      return box("div", "cv-buttons", [lines("cv-prompt", part.prompt), box("div", "cv-button-row", part.buttons.map((one) => ({ ...button(one.picked ? "cv-action cv-picked" : "cv-action", one.label, { kind: "button", button: one.id }), attrs: { type: "button", "aria-pressed": one.picked ? "true" : "false" } })))]);
    case "image":
      return box("figure", `cv-picture cv-pic-${part.lines}`, [
        part.src === "" ? el("p", "cv-picture-box cv-picture-gone", part.alt) : { tag: "img", class: "cv-picture-box", attrs: { src: part.src, alt: part.alt, ...(part.width > 0 ? { width: String(part.width), height: String(part.height) } : {}), decoding: "async" } },
        box("figcaption", "cv-picture-words", [el("span", "cv-caption", part.caption), ...(part.credit === "" ? [] : [el("span", "cv-credit", part.credit)])]),
      ]);
    case "steps":
      return box("div", "cv-steps", [
        el("span", "cv-step-count", part.count),
        el("h4", "cv-step-heading", part.heading),
        lines("cv-step-text", part.text),
        ...(part.extra === null ? [] : [partNode(part.extra)]),
        box("div", "cv-step-nav", [...(part.back ? [button("cv-action cv-back", "Back", { kind: "step", to: part.index - 1 })] : []), ...(part.next === "" ? [] : [button("cv-action", part.next, { kind: "step", to: part.index + 1 })]), ...(part.finished ? [el("span", "cv-finished", "Finished")] : [])]),
      ]);
  }
}

/**
 * @param {CardView} view
 * @returns {Node}
 */
export function cardNode(view) {
  return box("article", view.beside.length > 0 ? "cv-phone-card cv-two" : "cv-phone-card", [
    box("header", "cv-head", [el("h3", "cv-title", view.title), box("p", "cv-from", [el("span", "cv-by", view.by), ...(view.note === "" ? [] : [el("span", "cv-sent", view.note)])])]),
    box("div", "cv-main", view.main.map(partNode)),
    ...(view.beside.length > 0 ? [box("div", "cv-beside", view.beside.map(partNode))] : []),
  ]);
}

/**
 * @param {Node} node
 * @param {Maker} maker
 * @param {(tap: Tap) => void} act
 * @param {{ before: Map<string, Element>, now: Map<string, Element> }} [pictures]
 * @returns {Element}
 */
export function build(node, maker, act, pictures) {
  const src = node.tag === "img" ? (node.attrs?.src ?? "") : "";
  const kept = src === "" || pictures === undefined || pictures.now.has(src) ? undefined : pictures.before.get(src);
  if (kept !== undefined && pictures !== undefined) {
    pictures.now.set(src, kept);
    return kept;
  }
  const made = node.svg === true ? maker.createElementNS(svgSpace, node.tag) : maker.createElement(node.tag);
  if (src !== "" && pictures !== undefined && !pictures.now.has(src)) pictures.now.set(src, made);
  if (node.class !== undefined && node.class !== "") made.setAttribute("class", node.class);
  for (const [name, value] of Object.entries(node.attrs ?? {})) made.setAttribute(name, value);
  if (node.text !== undefined) made.textContent = node.text;
  for (const child of node.children ?? []) made.append(build(child, maker, act, pictures));
  const tap = node.tap;
  if (tap !== undefined) made.addEventListener("click", () => act(tap));
  return made;
}

/**
 * @param {{ card: ShownCard, state: CardState }[]} kept
 * @param {ShownCard[]} cards
 * @returns {{ card: ShownCard, state: CardState }[]}
 */
export function keptStates(kept, cards) {
  return cards.map((card) => {
    const key = cardKey(card);
    const before = kept.find((one) => cardKey(one.card) === key);
    return { card, state: before === undefined ? newCardState(card) : before.state };
  });
}

/**
 * @param {ShownCard} card
 * @param {number} fetchedAt
 * @param {number} now
 * @param {CardState} state
 * @returns {CardView}
 */
export function phoneView(card, fetchedAt, now, state) {
  return cardView(card, state, { startedAt: fetchedAt - card.ageMs, now }, phoneSizes);
}

/**
 * @param {number} count
 * @returns {string}
 */
export function countText(count) {
  if (count === 0) return "Nothing from Claude Code or Jarvis in the last hour.";
  return count === 1 ? "1 card from the last hour." : `${count} cards from the last hour.`;
}

/** @type {{ cards: { card: ShownCard, state: CardState }[], fetchedAt: number, timer: ReturnType<typeof setInterval> | null, shown: string, failed: boolean, pictures: Map<string, Element> }} */
const phone = { cards: [], fetchedAt: 0, timer: null, shown: "", failed: false, pictures: new Map() };

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function part(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`No #${id} on the page`);
  return found;
}

/**
 * @param {number} index
 * @param {Tap} tap
 */
async function tapCard(index, tap) {
  const one = phone.cards[index];
  if (one === undefined) return;
  const done = applyTap(one.card, one.state, tap);
  one.state = done.state;
  draw();
  if (done.answer === null) return;
  let status = 0;
  try {
    const response = await fetch("/api/canvas/answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(done.answer) });
    status = response.status;
  } catch {
    status = 0;
  }
  const key = cardKey(one.card);
  const current = phone.cards.find((each) => cardKey(each.card) === key);
  if (current !== undefined) current.state = { ...current.state, note: sentNote(status) };
  draw();
}

function draw() {
  const now = Date.now();
  const views = phone.cards.map((one) => phoneView(one.card, phone.fetchedAt, now, one.state));
  const key = JSON.stringify(views.map(stillView));
  if (phone.shown === key) return;
  phone.shown = key;
  phone.failed = false;
  part("canvas-summary").textContent = countText(views.length);
  const pictures = { before: phone.pictures, now: new Map() };
  part("canvas-list").replaceChildren(...views.map((view, index) => build(cardNode(view), document, (tap) => void tapCard(index, tap), pictures)));
  phone.pictures = pictures.now;
}

/**
 * @param {string} text
 */
function couldNotLoad(text) {
  part("canvas-summary").textContent = text;
  phone.failed = true;
}

export async function loadCanvasCards() {
  try {
    const response = await fetch("/api/canvas", { cache: "no-store" });
    if (response.status !== 200) {
      couldNotLoad(`Couldn't load the cards: the API replied ${response.status}.`);
      return false;
    }
    const cards = readPhoneCards(await response.json().catch(() => null));
    if (cards === null) {
      couldNotLoad("Couldn't read the API's reply.");
      return false;
    }
    phone.cards = keptStates(phone.cards, cards);
    phone.fetchedAt = Date.now();
    if (phone.failed) phone.shown = "";
    draw();
    return true;
  } catch {
    couldNotLoad("Couldn't reach the API.");
    return false;
  }
}

/**
 * @param {boolean} on
 */
export function showCanvasCard(on) {
  part("canvas-card").hidden = !on;
  if (!on) {
    if (phone.timer !== null) clearInterval(phone.timer);
    phone.timer = null;
    return;
  }
  if (phone.timer === null) phone.timer = setInterval(tick, 1000);
}

/**
 * @param {CardView} view
 * @returns {CardView}
 */
export function stillView(view) {
  const still = (/** @type {PartView} */ part) => (part.type === "timer" ? { ...part, clock: "" } : part);
  return { ...view, main: view.main.map(still), beside: view.beside.map(still) };
}

/**
 * @param {CardView} view
 * @returns {string[]}
 */
export function clockTexts(view) {
  return [...view.main, ...view.beside].flatMap((part) => (part.type === "timer" ? [part.done ? part.doneText : part.clock] : []));
}

/**
 * @param {Element} element
 * @returns {Element[]}
 */
function clocksIn(element) {
  return element.getAttribute("class") === "cv-clock" ? [element] : [...element.children].flatMap(clocksIn);
}

/**
 * @param {Element} card
 * @param {string[]} clocks
 */
export function setClocks(card, clocks) {
  for (const [at, element] of clocksIn(card).entries()) {
    const clock = clocks[at];
    if (clock !== undefined && element.textContent !== clock) element.textContent = clock;
  }
}

function tick() {
  if (!phone.cards.some((one) => JSON.stringify(one.card.body).includes("\"timer\""))) return;
  draw();
  const now = Date.now();
  const list = part("canvas-list");
  for (const [index, one] of phone.cards.entries()) {
    const card = list.children[index];
    if (card !== undefined) setClocks(card, clockTexts(phoneView(one.card, phone.fetchedAt, now, one.state)));
  }
}

/**
 * @param {{ card: ShownCard, state: CardState }[]} cards
 * @param {string} mode
 * @returns {{ card: ShownCard, state: CardState }[]}
 */
export function guestKept(cards, mode) {
  return cards.filter((one) => !guestDrops(one.card, mode));
}

/**
 * @param {string} mode
 */
export function canvasMode(mode) {
  if (part("canvas-card").hidden || mode !== "guest") return;
  phone.cards = guestKept(phone.cards, mode);
  draw();
  void loadCanvasCards();
}
