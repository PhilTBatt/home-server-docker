// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { applyTap, cardView, newCardState, partView, wallSizes } from "./canvas-card.js";

/**
 * @typedef {{ tag: string, class: string, tap?: string, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 * @typedef {import("./canvas-card.js").Tap} Tap
 */

/** @returns {Promise<{ CanvasCard: (props: { view: import("./canvas-card.js").CardView, act: (tap: Tap) => void }) => Node, Part: (props: { part: import("./canvas-card.js").PartView, act: (tap: Tap) => void }) => Node }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-canvas-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/**
 * @param {unknown} node
 * @returns {Node[]}
 */
function expand(node) {
  if (Array.isArray(node)) return node.flatMap(expand);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [{ type: "#text", props: { text: String(node) } }];
  const one = /** @type {Node} */ (node);
  if (typeof one.type === "function") return expand(one.type(one.props));
  if (typeof one.type !== "string") return expand(one.props.children);
  return [one];
}

/**
 * @param {unknown} node
 * @returns {Tree[]}
 */
function tree(node) {
  return expand(node).map((one) => {
    if (one.type === "#text") return { tag: "#text", class: "", text: String(one.props.text) };
    const children = tree(one.props.children);
    /** @type {Tree} */
    const out = { tag: String(one.type), class: String(one.props.class ?? "") };
    if (typeof one.props["data-cv-tap"] === "string") out.tap = one.props["data-cv-tap"];
    if (children.length > 0 && children.every((child) => child.tag === "#text")) out.text = children.map((child) => child.text).join("");
    else if (children.length > 0) out.children = children;
    return out;
  });
}

/**
 * @param {unknown} node
 * @returns {Node[]}
 */
function all(node) {
  return expand(node).flatMap((one) => (one.type === "#text" ? [] : [one, ...all(one.props.children)]));
}

/**
 * @param {Tree[]} trees
 * @returns {string[]}
 */
function texts(trees) {
  return trees.flatMap((one) => [...(one.text === undefined ? [] : [one.text]), ...texts(one.children ?? [])]);
}

const clock = { startedAt: 0, now: 0 };
const noTap = () => {};

/**
 * @param {import("./canvas-card.js").Part} part
 * @param {Partial<import("./canvas-card.js").CardState>} [state]
 */
function shown(part, state = {}) {
  const card = { from: /** @type {const} */ ("claude-code"), id: "x", title: "X", private: false, seconds: 60, ageMs: 0, body: { parts: [part] } };
  return partView(part, wallSizes.full, wallSizes, { ...newCardState(card), ...state }, clock);
}

test("text, notes and headings are drawn as text, line breaks as breaks, never as markup", async () => {
  const { Part } = await views();
  assert.deepEqual(tree(Part({ part: shown({ type: "heading", text: "Heading" }), act: noTap })), [{ tag: "h3", class: "cv-heading", text: "Heading" }]);
  assert.deepEqual(tree(Part({ part: shown({ type: "text", text: "Back at 6.\nDinner <b>is</b> in." }), act: noTap })), [{ tag: "p", class: "cv-text", children: [{ tag: "#text", class: "", text: "Back at 6." }, { tag: "br", class: "" }, { tag: "#text", class: "", text: "Dinner <b>is</b> in." }] }]);
  assert.deepEqual(tree(Part({ part: shown({ type: "note", text: "From the queue." }), act: noTap })), [{ tag: "p", class: "cv-note", text: "From the queue." }]);
  const source = readFileSync(new URL("./src/wall-canvas-view.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|className|style=\{?"/);
});

test("a number shows its value, unit, arrow and change in its tone, its label and change label", async () => {
  const { Part } = await views();
  assert.deepEqual(tree(Part({ part: shown({ type: "number", value: 3166, unit: "tests", label: "Passing", trend: "up", change: 4, changeLabel: "since yesterday (3162)", good: "up", note: "Four new." }), act: noTap })), [
    {
      tag: "div",
      class: "cv-number cv-good",
      children: [
        { tag: "div", class: "cv-number-row", children: [{ tag: "span", class: "cv-value", text: "3,166" }, { tag: "span", class: "cv-unit", text: "tests" }, { tag: "span", class: "cv-change", children: [{ tag: "span", class: "cv-arrow", text: "↑" }, { tag: "span", class: "cv-change-value", text: "+4" }] }] },
        { tag: "span", class: "cv-label", text: "Passing" },
        { tag: "span", class: "cv-change-label", text: "since yesterday (3162)" },
        { tag: "span", class: "cv-number-note", text: "Four new." },
      ],
    },
  ]);
  assert.deepEqual(tree(Part({ part: shown({ type: "number", value: 5, label: "Disk" }), act: noTap })), [{ tag: "div", class: "cv-number cv-plain", children: [{ tag: "div", class: "cv-number-row", children: [{ tag: "span", class: "cv-value", text: "5" }] }, { tag: "span", class: "cv-label", text: "Disk" }] }]);
});

test("lists, tables and more lines; an empty cell is an empty cell, and a long word is left to wrap in its cell", async () => {
  const { Part } = await views();
  assert.deepEqual(tree(Part({ part: shown({ type: "list", items: ["Scarf", "x".repeat(80)], ordered: true, more: 2 }), act: noTap })), [{ tag: "div", class: "cv-list-part", children: [{ tag: "ol", class: "cv-list cv-ordered", children: [{ tag: "li", class: "cv-item", text: "Scarf" }, { tag: "li", class: "cv-item", text: "x".repeat(80) }] }, { tag: "p", class: "cv-more", text: "and 2 more" }] }]);
  assert.deepEqual(tree(Part({ part: shown({ type: "table", columns: ["Job", "Done"], rows: [["Clip", ""]] }), act: noTap })), [{ tag: "div", class: "cv-table-part", children: [{ tag: "table", class: "cv-table", children: [{ tag: "thead", class: "", children: [{ tag: "tr", class: "", children: [{ tag: "th", class: "cv-th", text: "Job" }, { tag: "th", class: "cv-th", text: "Done" }] }] }, { tag: "tbody", class: "", children: [{ tag: "tr", class: "", children: [{ tag: "td", class: "cv-td", text: "Clip" }, { tag: "td", class: "cv-td cv-empty", text: "" }] }] }] }] }]);
  const css = readFileSync(new URL("./wall-canvas.css", import.meta.url), "utf8");
  for (const name of ["cv-text", "cv-item", "cv-td", "cv-check-text", "cv-option", "cv-title"]) assert.match(css, new RegExp(`\\.${name}[^{]*\\{[^}]*overflow-wrap: anywhere;`), `${name} wraps a long word rather than spilling`);
});

test("a chart is SVG drawn from the numbers: a break at each null, dots, grid labels, the unit on the axis and 22px labels", async () => {
  const { Part } = await views();
  const part = shown({ type: "chart", chart: "line", unit: "°C", labels: ["08:00", "10:00", "12:00"], series: [{ name: "Bedroom", values: [18.5, null, 20.5] }, { name: "Kitchen", values: [17, 18, 19] }], note: "10:00 is missing." });
  const nodes = all(Part({ part, act: noTap }));
  const svg = nodes.find((one) => one.type === "svg");
  assert.ok(svg !== undefined);
  assert.deepEqual([svg.props.width, svg.props.height, svg.props.viewBox], [1152, 190, "0 0 1152 190"], "drawn at its own size, so 22 means 22 pixels");
  assert.equal(nodes.filter((one) => one.type === "path").length, 1, "the bedroom's two readings with a gap draw no line; the kitchen's three draw one");
  assert.equal(nodes.filter((one) => one.type === "circle").length, 5);
  const labels = nodes.filter((one) => one.type === "text");
  for (const label of labels) assert.equal(label.props["font-size"], 22);
  assert.deepEqual(texts(tree(Part({ part, act: noTap }))).filter((one) => /°C|08:00|12:00|Bedroom|Kitchen|missing/.test(one)), ["°C", "08:00", "12:00", "Bedroom", "Kitchen", "10:00 is missing."]);
  const bars = all(Part({ part: shown({ type: "chart", chart: "bar", labels: ["Mon", "Tue"], series: [{ name: "Hours", values: [2, null] }] }), act: noTap }));
  assert.equal(bars.filter((one) => one.type === "rect").length, 1, "a null bar is left out");
});

test("a timer shows its label and clock, then its done words at zero", async () => {
  const { Part } = await views();
  const tea = { type: "timer", label: "Tea", durationSeconds: 90, doneText: "Tea's ready" };
  assert.deepEqual(tree(Part({ part: partView(tea, 600, wallSizes, newCardState({ from: "jarvis", id: "t", title: "T", private: false, seconds: 90, ageMs: 0, body: { parts: [tea] } }), { startedAt: 0, now: 30_000 }), act: noTap })), [{ tag: "div", class: "cv-timer", children: [{ tag: "span", class: "cv-timer-label", text: "Tea" }, { tag: "span", class: "cv-clock", text: "1:00" }] }]);
  assert.deepEqual(tree(Part({ part: partView(tea, 600, wallSizes, newCardState({ from: "jarvis", id: "t", title: "T", private: false, seconds: 90, ageMs: 0, body: { parts: [tea] } }), { startedAt: 0, now: 95_000 }), act: noTap })), [{ tag: "div", class: "cv-timer cv-done", children: [{ tag: "span", class: "cv-timer-label", text: "Tea" }, { tag: "span", class: "cv-clock", text: "Tea's ready" }] }]);
});

test("each tappable thing is a button the pointer can reach by its key, and tapping it acts", async () => {
  const { Part } = await views();
  /** @type {Tap[]} */
  const taps = [];
  const act = (/** @type {Tap} */ tap) => void taps.push(tap);
  const list = Part({ part: shown({ type: "checklist", items: [{ id: "keys", text: "Keys", done: false }, { id: "water", text: "Water", done: true }] }), act });
  assert.deepEqual(tree(list)[0]?.children?.[0]?.children?.map((row) => row.children?.[0]), [
    { tag: "button", class: "cv-check", tap: "item:keys", children: [{ tag: "span", class: "cv-box", text: "" }, { tag: "span", class: "cv-check-text", text: "Keys" }] },
    { tag: "button", class: "cv-check cv-ticked", tap: "item:water", children: [{ tag: "span", class: "cv-box", text: "✓" }, { tag: "span", class: "cv-check-text", text: "Water" }] },
  ]);
  const quiz = { type: "quiz", questions: [{ id: "q1", question: "Bits in a byte?", options: [{ text: "4" }, { text: "8" }], correct: 1, explain: "Eight." }] };
  const buttons = { type: "buttons", prompt: "Now?", buttons: [{ id: "now", label: "Now" }] };
  const steps = { type: "steps", steps: [{ heading: "One", text: "First" }, { heading: "Two", text: "Second" }] };
  const nodes = [...all(list), ...all(Part({ part: shown(quiz), act })), ...all(Part({ part: shown(buttons), act })), ...all(Part({ part: shown(steps), act })), ...all(Part({ part: shown(steps, { step: 1 }), act }))];
  const tappable = nodes.filter((one) => typeof one.props["data-cv-tap"] === "string");
  assert.deepEqual(tappable.map((one) => one.props["data-cv-tap"]), ["item:keys", "item:water", "option:0", "option:1", "button:now", "step-next", "step-back", "step-next"]);
  for (const one of tappable) {
    assert.equal(one.type, "button");
    assert.equal(one.props.type, "button");
    /** @type {() => void} */ (one.props.onClick)();
  }
  assert.deepEqual(taps, [{ kind: "tick", item: "keys" }, { kind: "tick", item: "water" }, { kind: "pick", choice: 0 }, { kind: "pick", choice: 1 }, { kind: "button", button: "now" }, { kind: "step", to: 1 }, { kind: "step", to: 0 }, { kind: "step", to: 2 }]);
});

test("after a pick the quiz shows the verdict, that option's feedback and the explanation, and Next", async () => {
  const { Part } = await views();
  const quiz = { type: "quiz", questions: [{ id: "q1", question: "Bits in a byte?", options: [{ text: "4", feedback: "A nibble." }, { text: "8" }], correct: 1, explain: "Eight." }, { id: "q2", question: "Next?", options: [{ text: "a" }, { text: "b" }], correct: 0, explain: "A." }] };
  const card = { from: /** @type {const} */ ("claude-code"), id: "x", title: "X", private: false, seconds: 60, ageMs: 0, body: { parts: [quiz] } };
  const picked = applyTap(card, newCardState(card), { kind: "pick", choice: 0 }).state;
  assert.deepEqual(tree(Part({ part: partView(quiz, 600, wallSizes, picked, clock), act: noTap })), [
    {
      tag: "div",
      class: "cv-quiz",
      children: [
        { tag: "div", class: "cv-quiz-top", children: [{ tag: "span", class: "cv-quiz-count", text: "Question 1 of 2" }, { tag: "button", class: "cv-action", tap: "next-question", text: "Next question" }] },
        { tag: "p", class: "cv-question", text: "Bits in a byte?" },
        { tag: "div", class: "cv-result cv-bad", children: [{ tag: "p", class: "cv-verdict", text: "4 isn't it: the answer is 8" }, { tag: "p", class: "cv-feedback", text: "A nibble." }, { tag: "p", class: "cv-explain", text: "Eight." }] },
      ],
    },
  ]);
});

test("the frame has the title, who sent it and the last tap's result, then the card with beside as its own column", async () => {
  const { CanvasCard } = await views();
  const card = { from: /** @type {const} */ ("jarvis"), id: "x", title: "Shopping list", private: false, seconds: 60, ageMs: 0, body: { parts: [{ type: "list", items: ["Milk"] }], beside: [{ type: "note", text: "From your note." }] } };
  const view = cardView(card, { ...newCardState(card), note: "Sent" }, clock, wallSizes);
  const drawn = tree(CanvasCard({ view, act: noTap }))[0];
  assert.equal(drawn?.class, "cv-frame");
  assert.deepEqual(drawn?.children?.[0], { tag: "header", class: "cv-head", children: [{ tag: "h2", class: "cv-title", text: "Shopping list" }, { tag: "p", class: "cv-from", children: [{ tag: "span", class: "cv-by", text: "From Jarvis" }, { tag: "span", class: "cv-sent", text: "Sent" }] }] });
  assert.deepEqual(drawn?.children?.[1]?.class, "cv-card cv-two");
  assert.deepEqual(drawn?.children?.[1]?.children?.map((one) => one.class), ["cv-main", "cv-beside"]);
  const one = tree(CanvasCard({ view: cardView({ ...card, body: { parts: card.body.parts } }, newCardState(card), clock, wallSizes), act: noTap }))[0];
  assert.deepEqual(one?.children?.map((part) => part.class), ["cv-head", "cv-card"]);
  assert.deepEqual(one?.children?.[0]?.children?.[1], { tag: "p", class: "cv-from", children: [{ tag: "span", class: "cv-by", text: "From Jarvis" }] });
});

test("a picture is an img of the hub's own address with its alt text, fitted inside its column, with the caption under it and the credit in small type", async () => {
  const { Part } = await views();
  const part = shown({ type: "image", mime: "image/png", picture: "/wall/canvas/picture/room-plan/0?v=1", width: 1200, height: 600, alt: "A floor plan", caption: "Room plan", credit: "A made-up site" });
  assert.deepEqual(tree(Part({ part, act: noTap })), [{ tag: "figure", class: "cv-picture cv-pic-5", children: [{ tag: "img", class: "cv-picture-box" }, { tag: "figcaption", class: "cv-picture-words", children: [{ tag: "span", class: "cv-caption", text: "Room plan" }, { tag: "span", class: "cv-credit", text: "A made-up site" }] }] }]);
  const img = all(Part({ part, act: noTap })).find((one) => one.type === "img");
  assert.deepEqual([img?.props.src, img?.props.alt, img?.props.width, img?.props.height], ["/api/wall/canvas/picture/room-plan/0?v=1", "A floor plan", 1200, 600], "its own size, so the page is laid out before it loads");
  assert.deepEqual(tree(Part({ part: shown({ type: "image", picture: "https://example.invalid/x.png", alt: "<b>A plan</b>", caption: "Plan" }), act: noTap }))[0]?.children?.[0], { tag: "p", class: "cv-picture-box cv-picture-gone", text: "<b>A plan</b>" }, "an address that isn't the hub's draws the alt text as text, never an img");
  const css = readFileSync(new URL("./wall-canvas.css", import.meta.url), "utf8");
  assert.match(css, /\.cv-picture-box \{[^}]*align-self: flex-start;\n  width: auto;\n  height: auto;\n  max-width: 100%;\n  max-height: [^;]+;[^}]*object-fit: contain;/, "fitted inside its column, never stretched or cropped");
  assert.doesNotMatch(css, /object-fit: (?:cover|fill)/);
  assert.match(css, /\.cv-credit \{[^}]*font-size: var\(--cv-small\);[^}]*color: var\(--muted\);/);
  for (const lines of [3, 4, 5, 6]) {
    const rule = lines === 6 ? /\.cv-picture-box \{[^}]*max-height: calc\(var\(--cv-body\) \* 7\.8 - 8px\);/ : new RegExp(`\\.cv-pic-${lines} \\.cv-picture-box \\{\\n  max-height: calc\\(var\\(--cv-body\\) \\* ${(lines * 1.3).toFixed(1)} - 8px\\);`);
    assert.match(css, rule, `${lines} lines of the body's 1.3 line height`);
  }
  const steps = shown({ type: "steps", steps: [{ heading: "One", text: "First", image: { mime: "image/png", picture: "/wall/canvas/picture/x/0?v=1", alt: "A", caption: "B" } }, { heading: "Two", text: "Second" }] });
  assert.ok(all(Part({ part: steps, act: noTap })).some((one) => one.type === "img" && one.props.src === "/api/wall/canvas/picture/x/0?v=1"), "a step's picture inside its step");
});
