// @ts-check

export const senderWords = { "claude-code": "Claude Code", jarvis: "Jarvis" };
export const answeringTypes = ["checklist", "quiz", "buttons", "steps"];
export const mostMoving = 9;
export const wallSizes = { full: 1152, main: 672, beside: 448, chartHeight: 190, font: 22 };
export const phoneSizes = { full: 320, main: 320, beside: 320, chartHeight: 170, font: 13 };

/**
 * @typedef {"claude-code" | "jarvis"} Sender
 * @typedef {Record<string, unknown> & { type: string }} Part
 * @typedef {{ parts: Part[], beside?: Part[] }} CardBody
 * @typedef {{ from: Sender, id: string, title: string, private: boolean, seconds: number, ageMs: number, body: CardBody }} ShownCard
 * @typedef {{ index: number, picked: number | null, right: number, done: boolean }} QuizState
 * @typedef {{ ticks: Record<string, boolean>, quiz: QuizState, button: string | null, step: number, finished: boolean, note: string }} CardState
 * @typedef {{ full: number, main: number, beside: number, chartHeight: number, font: number }} Sizes
 * @typedef {{ kind: "tick", item: string } | { kind: "pick", choice: number } | { kind: "next-question" } | { kind: "button", button: string } | { kind: "step", to: number }} Tap
 * @typedef {{ type: "checklist", item: string, done: boolean } | { type: "quiz", question: string, choice: number, right: boolean } | { type: "buttons", button: string } | { type: "steps", step: number, finished: boolean }} Answer
 * @typedef {{ from: Sender, id: string, answer: Answer }} AnswerBody
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{ x: number, y: number, text: string }} Label
 * @typedef {{ name: string, tone: string, paths: string[], dots: Point[], bars: { x: number, y: number, width: number, height: number }[] }} SeriesView
 * @typedef {{ type: "chart", chart: "line" | "bar", width: number, height: number, font: number, unit: string, plot: { left: number, top: number, right: number, bottom: number }, grid: Label[], xLabels: Label[], series: SeriesView[], legend: { name: string, tone: string }[], note: string, gaps: number }} ChartView
 * @typedef {{ type: "number", value: string, unit: string, label: string, arrow: string, change: string, changeLabel: string, tone: "good" | "bad" | "flat" | "plain", note: string }} NumberView
 * @typedef {{ type: "image", src: string, alt: string, caption: string, credit: string, lines: number, width: number, height: number }} ImageView
 * @typedef {{ type: "heading", text: string } | { type: "text", lines: string[] } | { type: "note", lines: string[] } | NumberView | { type: "list", items: string[], ordered: boolean, more: string } | { type: "table", columns: string[], rows: string[][], more: string } | ChartView | { type: "timer", label: string, clock: string, done: boolean, doneText: string } | { type: "checklist", items: { id: string, text: string, done: boolean }[], more: string } | QuizView | { type: "buttons", prompt: string[], buttons: { id: string, label: string, picked: boolean }[] } | StepsView | ImageView} PartView
 * @typedef {{ type: "quiz", count: string, question: string[], options: { text: string, state: "open" | "picked-right" | "picked-wrong" | "right" | "shut" }[], answered: boolean, verdict: string, feedback: string[], explain: string[], tone: "good" | "bad" | "plain", next: string, summary: string }} QuizView
 * @typedef {{ type: "steps", index: number, count: string, heading: string, text: string[], extra: PartView | null, back: boolean, next: string, finished: boolean }} StepsView
 * @typedef {{ key: string, title: string, by: string, main: PartView[], beside: PartView[], moving: number, note: string }} CardView
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is Part}
 */
function isPart(value) {
  return isObject(value) && typeof value.type === "string";
}

/**
 * @param {unknown} value
 * @returns {value is ShownCard}
 */
export function isShownCard(value) {
  if (!isObject(value) || !isObject(value.body)) return false;
  const parts = value.body.parts;
  const beside = value.body.beside;
  return (value.from === "claude-code" || value.from === "jarvis") && typeof value.id === "string" && /^[a-z0-9-]{1,40}$/.test(value.id) && typeof value.title === "string" && [...value.title].length <= 60 && typeof value.private === "boolean" && typeof value.seconds === "number" && typeof value.ageMs === "number" && Number.isFinite(value.ageMs) && Array.isArray(parts) && parts.length >= 1 && parts.length <= 6 && parts.every(isPart) && (beside === undefined || (Array.isArray(beside) && beside.length <= 3 && beside.every(isPart)));
}

/**
 * @param {unknown} value
 * @returns {ShownCard[] | null}
 */
export function readPhoneCards(value) {
  if (!isObject(value) || !Array.isArray(value.cards) || value.cards.length > 12) return null;
  return value.cards.filter(isShownCard);
}

/**
 * @param {ShownCard | null} card
 * @param {string | null | undefined} mode
 * @returns {boolean}
 */
export function guestDrops(card, mode) {
  return card !== null && card.private && mode === "guest";
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function text(value) {
  return typeof value === "string" ? value : "";
}

/**
 * @param {unknown} value
 * @returns {unknown[]}
 */
function list(value) {
  return Array.isArray(value) ? value : [];
}

/**
 * @param {unknown} value
 * @returns {string[]}
 */
function lines(value) {
  return text(value).split("\n");
}

/**
 * @param {ShownCard} card
 * @returns {Part[]}
 */
function allParts(card) {
  return [...card.body.parts, ...(card.body.beside ?? [])];
}

/**
 * @param {ShownCard} card
 * @param {string} type
 * @returns {Part | null}
 */
function partOf(card, type) {
  return allParts(card).find((one) => one.type === type) ?? null;
}

/**
 * @param {ShownCard} card
 * @returns {string}
 */
export function cardKey(card) {
  const words = `${card.title}\n${JSON.stringify(card.body)}`;
  let hash = 5381;
  for (let at = 0; at < words.length; at++) hash = ((hash * 33) ^ words.charCodeAt(at)) >>> 0;
  return `${card.from}/${card.id}/${hash.toString(16)}`;
}

/**
 * @param {ShownCard} card
 * @returns {CardState}
 */
export function newCardState(card) {
  /** @type {Record<string, boolean>} */
  const ticks = {};
  const checklist = partOf(card, "checklist");
  for (const item of list(checklist?.items)) if (isObject(item) && typeof item.id === "string") ticks[item.id] = item.done === true;
  return { ticks, quiz: { index: 0, picked: null, right: 0, done: false }, button: null, step: 0, finished: false, note: "" };
}

/**
 * @param {number} value
 * @returns {string}
 */
export function numberText(value) {
  if (!Number.isFinite(value)) return "";
  const plain = String(Math.abs(value));
  if (plain.includes("e")) return String(value);
  const [whole, fraction] = plain.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${value < 0 ? "−" : ""}${grouped}${fraction === undefined ? "" : `.${fraction}`}`;
}

/**
 * @param {number} value
 * @returns {string}
 */
export function changeText(value) {
  if (value === 0) return "0";
  return `${value > 0 ? "+" : "−"}${numberText(Math.abs(value))}`;
}

/**
 * @param {Part} part
 * @returns {NumberView}
 */
export function numberView(part) {
  const change = typeof part.change === "number" ? part.change : null;
  const trend = part.trend === "up" || part.trend === "down" || part.trend === "flat" ? part.trend : change === null ? null : change > 0 ? "up" : change < 0 ? "down" : "flat";
  const good = part.good === "up" || part.good === "down" ? part.good : null;
  const tone = trend === null ? "plain" : trend === "flat" ? "flat" : good === null ? "plain" : trend === good ? "good" : "bad";
  const arrow = trend === "up" ? "↑" : trend === "down" ? "↓" : trend === "flat" ? "→" : "";
  return { type: "number", value: typeof part.value === "number" ? numberText(part.value) : "", unit: text(part.unit), label: text(part.label), arrow, change: change === null ? "" : changeText(change), changeLabel: text(part.changeLabel), tone, note: text(part.note) };
}

export const valueSizes = [9, 13, 18];
export const doubleWide = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6\u{1F000}-\u{1FAFF}\u{20000}-\u{3FFFD}]/u;

/**
 * @param {string} words
 * @returns {number}
 */
export function textWidth(words) {
  return [...words].reduce((sum, char) => sum + (doubleWide.test(char) ? 2 : char === "W" || char === "M" ? 1.5 : 1), 0);
}

/**
 * @param {string} value
 * @returns {string}
 */
export function valueSize(value) {
  const chars = [...value].length;
  const size = valueSizes.filter((most) => chars > most).length;
  return size === 0 ? "" : `cv-value-${size}`;
}

/**
 * @param {number} step
 * @returns {number}
 */
function niceStep(step) {
  if (!(step > 0) || !Number.isFinite(step)) return 1;
  const power = 10 ** Math.floor(Math.log10(step));
  const scaled = step / power;
  return (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 2.5 ? 2.5 : scaled <= 5 ? 5 : 10) * power;
}

/**
 * @param {number} value
 * @returns {string}
 */
function axisText(value) {
  const rounded = Math.round(value * 1000) / 1000;
  return numberText(Object.is(rounded, -0) ? 0 : rounded);
}

/**
 * @param {Record<string, unknown>} part
 * @param {number} width
 * @param {Sizes} sizes
 * @returns {ChartView}
 */
export function chartView(part, width, sizes) {
  const chart = part.chart === "bar" ? "bar" : "line";
  const labels = list(part.labels).map(text);
  const series = list(part.series).filter(isObject).slice(0, 3);
  const values = series.flatMap((one) => list(one.values)).filter((value) => typeof value === "number" && Number.isFinite(value));
  const numbers = /** @type {number[]} */ (values);
  const font = sizes.font;
  const height = sizes.chartHeight;
  let low = numbers.length === 0 ? 0 : Math.min(...numbers);
  let high = numbers.length === 0 ? 1 : Math.max(...numbers);
  if (chart === "bar") {
    low = Math.min(0, low);
    high = Math.max(0, high);
  }
  if (low === high) {
    low -= 1;
    high += 1;
  }
  const step = niceStep((high - low) / 3);
  const bottomTick = Math.floor(low / step) * step;
  const topTick = Math.ceil(high / step) * step;
  /** @type {number[]} */
  const ticks = [];
  for (let at = bottomTick; at <= topTick + step / 2 && ticks.length < 8; at += step) ticks.push(at);
  const tickWidth = Math.max(...ticks.map((tick) => axisText(tick).length)) * font * 0.62 + 12;
  const longest = Math.max(1, ...labels.map(textWidth));
  const halfLabel = Math.ceil(longest * font * 0.3) + 4;
  const unit = text(part.unit);
  const plot = { left: Math.round(Math.max(tickWidth, halfLabel)), top: Math.round(font * (unit === "" ? 0.8 : 1.8)), right: width - Math.max(Math.round(font * 0.6), halfLabel), bottom: height - Math.round(font * 1.6) };
  const span = topTick - bottomTick || 1;
  const yOf = (/** @type {number} */ value) => plot.bottom - ((value - bottomTick) / span) * (plot.bottom - plot.top);
  const count = Math.max(1, labels.length);
  const slot = (plot.right - plot.left) / count;
  const xOf = (/** @type {number} */ index) => (chart === "bar" ? plot.left + slot * (index + 0.5) : count === 1 ? (plot.left + plot.right) / 2 : plot.left + ((plot.right - plot.left) * index) / (count - 1));
  const labelWidth = longest * font * 0.6 + font;
  const room = Math.max(1, Math.floor((plot.right - plot.left) / labelWidth));
  const every = Math.ceil(count / room);
  const tones = ["s1", "s2", "s3"];
  let gaps = 0;
  const drawn = series.map((one, index) => {
    const tone = tones[index] ?? "s1";
    const seriesValues = list(one.values);
    if (chart === "bar") {
      const barWidth = (slot * 0.72) / series.length;
      const bars = seriesValues.flatMap((value, at) => {
        if (typeof value !== "number") {
          gaps++;
          return [];
        }
        const x = plot.left + slot * at + slot * 0.14 + barWidth * index;
        const top = yOf(Math.max(value, 0));
        const base = yOf(Math.min(value, 0));
        return [{ x: Math.round(x * 10) / 10, y: Math.round(top * 10) / 10, width: Math.round(barWidth * 10) / 10, height: Math.max(1, Math.round((base - top) * 10) / 10) }];
      });
      return { name: text(one.name), tone, paths: [], dots: [], bars };
    }
    /** @type {Point[][]} */
    const runs = [[]];
    for (const [at, value] of seriesValues.entries()) {
      if (typeof value !== "number") {
        gaps++;
        if ((runs.at(-1) ?? []).length > 0) runs.push([]);
        continue;
      }
      (runs.at(-1) ?? []).push({ x: Math.round(xOf(at) * 10) / 10, y: Math.round(yOf(value) * 10) / 10 });
    }
    const kept = runs.filter((run) => run.length > 0);
    return { name: text(one.name), tone, paths: kept.filter((run) => run.length > 1).map((run) => run.map((point, at) => `${at === 0 ? "M" : "L"}${point.x} ${point.y}`).join(" ")), dots: kept.flat(), bars: [] };
  });
  return {
    type: "chart",
    chart,
    width,
    height,
    font,
    unit,
    plot,
    grid: ticks.map((tick) => ({ x: plot.left - 8, y: Math.round(yOf(tick) * 10) / 10, text: axisText(tick) })),
    xLabels: labels.flatMap((label, index) => (index % every === 0 ? [{ x: Math.round(xOf(index) * 10) / 10, y: height - Math.round(font * 0.3), text: label }] : [])),
    series: drawn,
    legend: series.length > 1 ? drawn.map((one) => ({ name: one.name, tone: one.tone })) : [],
    note: text(part.note),
    gaps,
  };
}

/**
 * @param {number} ms
 * @returns {string}
 */
export function clockText(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const rest = seconds % 60;
  const two = (/** @type {number} */ value) => String(value).padStart(2, "0");
  if (days > 0) return `${days} ${days === 1 ? "day" : "days"} ${two(hours)}:${two(minutes)}:${two(rest)}`;
  if (hours > 0) return `${hours}:${two(minutes)}:${two(rest)}`;
  return `${minutes}:${two(rest)}`;
}

/**
 * @param {Part} part
 * @param {number} startedAt
 * @param {number} now
 * @returns {number}
 */
export function timerLeftMs(part, startedAt, now) {
  const until = typeof part.until === "string" ? Date.parse(part.until) : Number.NaN;
  const end = Number.isFinite(until) ? until : typeof part.durationSeconds === "number" ? startedAt + part.durationSeconds * 1000 : now;
  return Math.max(0, end - now);
}

/**
 * @param {number} more
 * @returns {string}
 */
function moreText(more) {
  return more > 0 ? `and ${numberText(more)} more` : "";
}

/**
 * @param {Part} part
 * @param {CardState} state
 * @returns {QuizView}
 */
function quizView(part, state) {
  const questions = list(part.questions).filter(isObject);
  const index = Math.min(state.quiz.index, Math.max(0, questions.length - 1));
  const question = questions[index] ?? {};
  const options = list(question.options).filter(isObject);
  const correct = typeof question.correct === "number" ? question.correct : -1;
  const picked = state.quiz.picked;
  const answered = picked !== null;
  const last = index >= questions.length - 1;
  const summary = state.quiz.done ? `${state.quiz.right} of ${questions.length} right` : "";
  return {
    type: "quiz",
    count: questions.length > 1 ? `Question ${index + 1} of ${questions.length}` : "Question",
    question: lines(question.question),
    options: options.map((option, at) => ({ text: text(option.text), state: !answered ? "open" : at === picked ? (at === correct ? "picked-right" : "picked-wrong") : at === correct ? "right" : "shut" })),
    answered,
    verdict: picked === null ? "" : picked === correct ? `${text(options[picked]?.text)} is right` : `${text(options[picked]?.text)} isn't it: the answer is ${text(options[correct]?.text)}`,
    feedback: answered && typeof options[picked]?.feedback === "string" ? lines(options[picked]?.feedback) : [],
    explain: answered ? lines(question.explain) : [],
    tone: !answered ? "plain" : picked === correct ? "good" : "bad",
    next: !answered || state.quiz.done ? "" : last ? "Finish" : "Next question",
    summary,
  };
}

export const pictureAddress = /^\/(?:wall\/canvas\/picture\/[a-z0-9-]{1,40}|canvas\/picture\/(?:claude-code|jarvis)\/[a-z0-9-]{1,40})\/[01]\?v=[1-9][0-9]{0,14}$/;
export const pictureLines = { budget: 7, least: 3 };

/**
 * @param {unknown} value
 * @returns {string}
 */
export function pictureSrc(value) {
  return typeof value === "string" && pictureAddress.test(value) ? `/api${value}` : "";
}

/**
 * @param {string} words
 * @param {number} chars
 * @returns {number}
 */
function wrapped(words, chars) {
  return words === "" ? 0 : Math.max(1, Math.ceil(textWidth(words) / chars));
}

/**
 * @param {Record<string, unknown>} part
 * @param {number} chars
 * @returns {ImageView}
 */
export function imageView(part, chars) {
  const caption = text(part.caption);
  const credit = text(part.credit);
  const lines = Math.max(pictureLines.least, pictureLines.budget - wrapped(caption, chars) - wrapped(credit, chars));
  const side = (/** @type {unknown} */ value) => (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 2400 ? value : 0);
  const width = side(part.width);
  const height = side(part.height);
  return { type: "image", src: pictureSrc(part.picture), alt: text(part.alt), caption, credit, lines, width: width > 0 && height > 0 ? width : 0, height: width > 0 && height > 0 ? height : 0 };
}

/**
 * @param {number} width
 * @param {Sizes} sizes
 * @returns {number}
 */
export function lineCharsFor(width, sizes) {
  return width >= sizes.full ? 60 : 28;
}

/**
 * @param {Part} part
 * @param {number} width
 * @param {Sizes} sizes
 * @param {CardState} state
 * @returns {StepsView}
 */
function stepsView(part, width, sizes, state) {
  const steps = list(part.steps).filter(isObject);
  const index = Math.min(state.step, Math.max(0, steps.length - 1));
  const step = steps[index] ?? {};
  /** @type {PartView | null} */
  let extra = null;
  if (Array.isArray(step.list)) extra = { type: "list", items: step.list.map(text), ordered: false, more: "" };
  else if (isObject(step.number)) extra = numberView({ ...step.number, type: "number" });
  else if (isObject(step.chart)) extra = chartView(step.chart, width, sizes);
  else if (isObject(step.image)) extra = imageView(step.image, lineCharsFor(width, sizes));
  const last = index >= steps.length - 1;
  return { type: "steps", index, count: `Step ${index + 1} of ${steps.length}`, heading: text(step.heading), text: lines(step.text), extra, back: index > 0 && !state.finished, next: state.finished ? "" : last ? "Done" : "Next", finished: state.finished };
}

/**
 * @param {Part} part
 * @param {number} width
 * @param {Sizes} sizes
 * @param {CardState} state
 * @param {{ startedAt: number, now: number }} clock
 * @returns {PartView}
 */
export function partView(part, width, sizes, state, clock) {
  switch (part.type) {
    case "heading":
      return { type: "heading", text: text(part.text) };
    case "text":
      return { type: "text", lines: lines(part.text) };
    case "note":
      return { type: "note", lines: lines(part.text) };
    case "number":
      return numberView(part);
    case "list":
      return { type: "list", items: list(part.items).map(text), ordered: part.ordered === true, more: moreText(typeof part.more === "number" ? part.more : 0) };
    case "table": {
      const columns = list(part.columns).map(text);
      return { type: "table", columns, rows: list(part.rows).map((row) => columns.map((_, at) => text(list(row)[at]))), more: moreText(typeof part.more === "number" ? part.more : 0) };
    }
    case "chart":
      return chartView(part, width, sizes);
    case "timer": {
      const left = timerLeftMs(part, clock.startedAt, clock.now);
      return { type: "timer", label: text(part.label), clock: clockText(left), done: left === 0, doneText: text(part.doneText) || "Time's up" };
    }
    case "checklist":
      return { type: "checklist", items: list(part.items).filter(isObject).map((item) => ({ id: text(item.id), text: text(item.text), done: state.ticks[text(item.id)] ?? item.done === true })), more: moreText(typeof part.more === "number" ? part.more : 0) };
    case "quiz":
      return quizView(part, state);
    case "buttons":
      return { type: "buttons", prompt: lines(part.prompt), buttons: list(part.buttons).filter(isObject).map((button) => ({ id: text(button.id), label: text(button.label), picked: state.button === button.id })) };
    case "steps":
      return stepsView(part, width, sizes, state);
    case "image":
      return imageView(part, lineCharsFor(width, sizes));
    default:
      return { type: "note", lines: ["This part isn't one the wall draws yet."] };
  }
}

/**
 * @param {ShownCard} card
 * @param {CardState} state
 * @param {{ startedAt: number, now: number }} clock
 * @param {Sizes} sizes
 * @returns {CardView}
 */
export function cardView(card, state, clock, sizes) {
  const beside = card.body.beside ?? [];
  const twoColumns = beside.length > 0;
  const main = card.body.parts.map((part) => partView(part, twoColumns ? sizes.main : sizes.full, sizes, state, clock));
  const right = beside.map((part) => partView(part, sizes.beside, sizes, state, clock));
  const moving = [...main, ...right].filter((part) => part.type === "timer" && !part.done).length;
  return { key: cardKey(card), title: card.title, by: `From ${senderWords[card.from]}`, main, beside: right, moving: Math.min(moving, mostMoving), note: state.note };
}

/**
 * @param {ShownCard} card
 * @param {CardState} state
 * @param {Tap} tap
 * @returns {{ state: CardState, answer: AnswerBody | null }}
 */
export function applyTap(card, state, tap) {
  const answerOf = (/** @type {Answer} */ answer) => ({ from: card.from, id: card.id, answer });
  if (tap.kind === "tick") {
    const part = partOf(card, "checklist");
    if (part === null || !list(part.items).some((item) => isObject(item) && item.id === tap.item)) return { state, answer: null };
    const done = !(state.ticks[tap.item] ?? false);
    return { state: { ...state, ticks: { ...state.ticks, [tap.item]: done } }, answer: answerOf({ type: "checklist", item: tap.item, done }) };
  }
  if (tap.kind === "pick") {
    const part = partOf(card, "quiz");
    const questions = list(part?.questions).filter(isObject);
    const question = questions[state.quiz.index];
    if (question === undefined || state.quiz.picked !== null || tap.choice < 0 || tap.choice >= list(question.options).length) return { state, answer: null };
    const right = tap.choice === question.correct;
    return { state: { ...state, quiz: { ...state.quiz, picked: tap.choice, right: state.quiz.right + (right ? 1 : 0) } }, answer: answerOf({ type: "quiz", question: text(question.id), choice: tap.choice, right }) };
  }
  if (tap.kind === "next-question") {
    const count = list(partOf(card, "quiz")?.questions).length;
    if (state.quiz.picked === null || state.quiz.done) return { state, answer: null };
    if (state.quiz.index >= count - 1) return { state: { ...state, quiz: { ...state.quiz, done: true } }, answer: null };
    return { state: { ...state, quiz: { ...state.quiz, index: state.quiz.index + 1, picked: null } }, answer: null };
  }
  if (tap.kind === "button") {
    const part = partOf(card, "buttons");
    if (part === null || !list(part.buttons).some((button) => isObject(button) && button.id === tap.button)) return { state, answer: null };
    return { state: { ...state, button: tap.button }, answer: answerOf({ type: "buttons", button: tap.button }) };
  }
  const count = list(partOf(card, "steps")?.steps).length;
  if (count === 0 || state.finished) return { state, answer: null };
  if (tap.to < state.step) return { state: { ...state, step: Math.max(0, tap.to) }, answer: null };
  if (tap.to >= count) return { state: { ...state, finished: true }, answer: answerOf({ type: "steps", step: count - 1, finished: true }) };
  if (tap.to === state.step) return { state, answer: null };
  return { state: { ...state, step: tap.to }, answer: answerOf({ type: "steps", step: tap.to, finished: false }) };
}

/**
 * @param {number} status
 * @returns {string}
 */
export function sentNote(status) {
  if (status === 200) return "Sent";
  if (status === 409) return "Not sent: the card isn't on the wall now";
  if (status === 403) return "Not sent: it's private while guests are here";
  if (status === 404) return "Not sent: the card has gone";
  return "Not sent: the hub didn't take it";
}

export const captionedLook = { scale: 0.82, x: 640, y: 28 };
export const fitClasses = ["cv-fit-1", "cv-fit-2", "cv-fit-3"];
export const cardMostHeight = 540;
export const frameMostHeight = 624;
export const captionRoom = 511;

/**
 * @param {(fit: string, underCaption: boolean) => boolean} overflows
 * @param {boolean} [captioned]
 * @returns {string}
 */
export function fitFor(overflows, captioned = false) {
  if (!overflows("", false)) return "";
  for (const fit of fitClasses) if (!overflows(fit, captioned)) return fit;
  return fitClasses.at(-1) ?? "";
}

/**
 * @param {boolean} captioned
 * @param {string} fit
 * @returns {boolean}
 */
export function shrunkUnderCaption(captioned, fit) {
  return captioned && !fitClasses.includes(fit);
}

/**
 * @param {{ left: number, top: number, width: number, height: number }} box
 * @param {boolean} captioned
 * @returns {{ left: number, top: number, width: number, height: number }}
 */
export function captionedBox(box, captioned) {
  if (!captioned) return box;
  const { scale, x, y } = captionedLook;
  return { left: x + (box.left - x) * scale, top: y + (box.top - y) * scale, width: box.width * scale, height: box.height * scale };
}

/**
 * @param {boolean} shown
 * @param {boolean} captioned
 * @param {{ key: string, box: { left: number, top: number, width: number, height: number } }[]} found
 * @returns {{ kind: "canvas", key: string, box: { left: number, top: number, width: number, height: number } }[]}
 */
export function tapTargets(shown, captioned, found) {
  if (!shown) return [];
  return found.filter((one) => /^(item:[a-z0-9-]{1,20}|option:[0-3]|next-question|button:[a-z0-9-]{1,20}|step-back|step-next)$/.test(one.key) && one.box.width > 0 && one.box.height > 0).map((one) => ({ kind: "canvas", key: one.key, box: captionedBox(one.box, captioned) }));
}
