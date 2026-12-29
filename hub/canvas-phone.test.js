// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { applyTap, newCardState, phoneSizes } from "./canvas-card.js";
import { build, cardNode, clockTexts, countText, guestKept, keptStates, partNode, phoneView, setClocks, stillView, svgSpace } from "./canvas-phone.js";
import { wiringProblems } from "./card-wiring.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { openPage, replied } from "./page-rig.js";

/**
 * @typedef {import("./canvas-card.js").ShownCard} ShownCard
 * @typedef {import("./canvas-card.js").Tap} Tap
 * @typedef {{ tag: string, space: string | null, attrs: Record<string, string>, text: string, children: Fake[], listeners: Record<string, () => void> }} Fake
 */

function maker() {
  /** @param {string | null} space @param {string} tag @returns {Fake} */
  const make = (space, tag) => {
    /** @type {Fake} */
    const one = { tag, space, attrs: {}, text: "", children: [], listeners: {} };
    return /** @type {Fake} */ (
      /** @type {unknown} */ ({
        ...one,
        get textContent() {
          return this.text;
        },
        set textContent(value) {
          this.text = value;
        },
        setAttribute(/** @type {string} */ name, /** @type {string} */ value) {
          this.attrs[name] = value;
        },
        append(/** @type {Fake} */ child) {
          this.children.push(child);
        },
        addEventListener(/** @type {string} */ kind, /** @type {() => void} */ listener) {
          this.listeners[kind] = listener;
        },
      })
    );
  };
  return { createElement: (/** @type {string} */ tag) => make(null, tag), createElementNS: (/** @type {string} */ space, /** @type {string} */ tag) => make(space, tag) };
}

/** @type {ShownCard} */
const shopping = { from: "jarvis", id: "shopping-list", title: "Shopping list", private: false, seconds: 120, ageMs: 2000, body: { parts: [{ type: "checklist", items: [{ id: "milk", text: "Milk", done: false }] }], beside: [{ type: "note", text: "From your note." }] } };

test("the phone draws the same parts from the same views, every word as text", () => {
  const view = phoneView(shopping, 10_000, 10_000, newCardState(shopping));
  assert.deepEqual(cardNode(view), {
    tag: "article",
    class: "cv-phone-card cv-two",
    children: [
      { tag: "header", class: "cv-head", children: [{ tag: "h3", class: "cv-title", text: "Shopping list" }, { tag: "p", class: "cv-from", children: [{ tag: "span", class: "cv-by", text: "From Jarvis" }] }] },
      { tag: "div", class: "cv-main", children: [{ tag: "div", class: "cv-checklist-part", children: [{ tag: "ul", class: "cv-checklist", children: [{ tag: "li", class: "cv-check-row", children: [{ tag: "button", class: "cv-check", text: undefined, attrs: { type: "button", "aria-pressed": "false" }, tap: { kind: "tick", item: "milk" }, children: [{ tag: "span", class: "cv-box", text: "" }, { tag: "span", class: "cv-check-text", text: "Milk" }] }] }] }] }] },
      { tag: "div", class: "cv-beside", children: [{ tag: "p", class: "cv-note", children: [{ tag: "span", class: "cv-line", text: "From your note." }] }] },
    ],
  });
  assert.deepEqual(partNode({ type: "text", lines: ["Back at 6.", "<b>x</b>"] }), { tag: "p", class: "cv-text", children: [{ tag: "span", class: "cv-line", text: "Back at 6." }, { tag: "span", class: "cv-line", text: "<b>x</b>" }] });
  assert.deepEqual(partNode({ type: "table", columns: ["A"], rows: [[""]], more: "" }), { tag: "div", class: "cv-table-part", children: [{ tag: "table", class: "cv-table", children: [{ tag: "thead", class: "", children: [{ tag: "tr", class: "", children: [{ tag: "th", class: "cv-th", text: "A" }] }] }, { tag: "tbody", class: "", children: [{ tag: "tr", class: "", children: [{ tag: "td", class: "cv-td cv-empty", text: "" }] }] }] }] });
});

test("building uses only elements, attributes and textContent, puts SVG in its namespace, and a tap calls back with its own tap", () => {
  /** @type {Tap[]} */
  const taps = [];
  const chart = { type: "chart", chart: "line", labels: ["a", "b"], series: [{ name: "x", values: [1, 2] }], unit: "W" };
  const card = { ...shopping, body: { parts: [{ type: "buttons", prompt: "Now?", buttons: [{ id: "now", label: "Now" }] }, chart] } };
  const made = /** @type {Fake} */ (/** @type {unknown} */ (build(cardNode(phoneView(card, 0, 0, newCardState(card))), /** @type {never} */ (maker()), (tap) => void taps.push(tap))));
  /** @param {Fake} one @returns {Fake[]} */
  const flat = (one) => [one, ...one.children.flatMap(flat)];
  const every = flat(made);
  const button = every.find((one) => one.attrs["class"] === "cv-action");
  assert.ok(button !== undefined);
  assert.equal(button.text, "Now");
  button.listeners.click?.();
  assert.deepEqual(taps, [{ kind: "button", button: "now" }]);
  const svg = every.filter((one) => one.space === svgSpace).map((one) => one.tag);
  assert.ok(svg.includes("svg") && svg.includes("path") && svg.includes("text"));
  assert.ok(every.filter((one) => one.space === null).every((one) => !["svg", "path", "circle", "line", "rect", "g", "text"].includes(one.tag)));
  assert.deepEqual(every.find((one) => one.tag === "svg")?.attrs, { class: "cv-svg", viewBox: `0 0 ${phoneSizes.full} ${phoneSizes.chartHeight}`, role: "img", "aria-label": "A line chart" });
  const source = readFileSync(new URL("./canvas-phone.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
});

test("a card's taps are kept while it's the same card, and start again when it's replaced", () => {
  const ticked = applyTap(shopping, newCardState(shopping), { kind: "tick", item: "milk" }).state;
  const kept = keptStates([{ card: shopping, state: ticked }], [{ ...shopping, ageMs: 30_000 }]);
  assert.equal(kept[0]?.state.ticks.milk, true);
  const replaced = keptStates([{ card: shopping, state: ticked }], [{ ...shopping, title: "New list" }]);
  assert.equal(replaced[0]?.state.ticks.milk, false);
  assert.deepEqual([countText(0), countText(1), countText(3)], ["Nothing from Claude Code or Jarvis in the last hour.", "1 card from the last hour.", "3 cards from the last hour."]);
});

test("a timer's tick changes only its clock's words: the list isn't rebuilt under a finger", () => {
  const timed = { ...shopping, body: { parts: [{ type: "checklist", items: [{ id: "milk", text: "Milk", done: false }] }, { type: "timer", label: "Tea", durationSeconds: 60 }] } };
  const at = (/** @type {number} */ now) => phoneView(timed, 0, now, newCardState(timed));
  assert.equal(JSON.stringify(stillView(at(1_000))), JSON.stringify(stillView(at(2_000))), "a second later the drawing's key is the same, so nothing is rebuilt");
  assert.notEqual(JSON.stringify(stillView(at(1_000))), JSON.stringify(stillView(at(61_000))), "reaching zero changes what's drawn, so that redraws once");
  assert.deepEqual(clockTexts(at(1_000)), ["0:57"], "the card was 2 seconds old when read");
  /** @type {{ tag: string, attrs: Record<string, string>, text: string, children: unknown[] }[]} */
  const made = [];
  const make = (/** @type {string} */ tag) => {
    const one = { tag, attrs: /** @type {Record<string, string>} */ ({}), text: "", children: /** @type {unknown[]} */ ([]), get textContent() { return this.text; }, set textContent(value) { this.text = value; }, setAttribute(/** @type {string} */ name, /** @type {string} */ value) { this.attrs[name] = value; }, getAttribute(/** @type {string} */ name) { return this.attrs[name] ?? null; }, append(/** @type {unknown} */ child) { this.children.push(child); }, addEventListener() {} };
    made.push(one);
    return one;
  };
  const card = build(cardNode(at(1_000)), /** @type {never} */ ({ createElement: make, createElementNS: (/** @type {string} */ _space, /** @type {string} */ tag) => make(tag) }), () => {});
  const before = made.map((one) => ({ one, text: one.text }));
  setClocks(card, clockTexts(at(2_000)));
  const changed = before.filter(({ one, text }) => one.text !== text);
  assert.deepEqual(changed.map(({ one }) => [one.attrs.class, one.text]), [["cv-clock", "0:56"]], "only the clock's words, on the same element");
  const source = readFileSync(new URL("./canvas-phone.js", import.meta.url), "utf8");
  assert.match(source, /const key = JSON\.stringify\(views\.map\(stillView\)\);/);
  assert.match(source, /if \(phone\.timer === null\) phone\.timer = setInterval\(tick, 1000\);/);
});

test("a private card leaves the phone the moment the app hears guest mode has started, and the list is asked for again", () => {
  const mine = { card: { ...shopping, id: "mine", private: true }, state: newCardState(shopping) };
  const open = { card: shopping, state: newCardState(shopping) };
  assert.deepEqual(guestKept([mine, open], "guest").map((one) => one.card.id), ["shopping-list"]);
  assert.deepEqual(guestKept([mine, open], "normal").map((one) => one.card.id), ["mine", "shopping-list"]);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /if \(guests !== \(now\.mode === "guest"\)\) guestsChanged\(\);/);
  assert.match(app, /for \(const card of guestCardsOn\(knownFeatures \?\? \{\}\)\) if \(cardLoads\[card\]\.busy\?\.\(\) !== true\) hush\(card\);/);
  assert.match(app, /if \(card === "canvas-card"\) return hushClaude\(\);/);
  assert.match(app, /function hushClaude\(\) \{\n {2}canvasMode\(modeSeen \?\? ""\);/);
  const source = readFileSync(new URL("./canvas-phone.js", import.meta.url), "utf8");
  assert.match(source, /phone\.cards = guestKept\(phone\.cards, mode\);\n {2}draw\(\);\n {2}void loadCanvasCards\(\);/);
});

test("on the phone a long value is drawn smaller rather than broken across lines, and a table's columns share the width evenly", () => {
  assert.equal(partNode({ type: "number", value: "−999,999,999,999,999.9", unit: "", label: "Big", arrow: "", change: "", changeLabel: "", tone: "plain", note: "" }).children?.[0]?.children?.[0]?.class, "cv-value cv-value-3");
  assert.equal(partNode({ type: "number", value: "12", unit: "", label: "Small", arrow: "", change: "", changeLabel: "", tone: "plain", note: "" }).children?.[0]?.children?.[0]?.class, "cv-value");
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(css, /\.cv-phone-card \.cv-value \{[^}]*white-space: nowrap;/);
  assert.match(css, /\.cv-phone-card \.cv-table \{\n  width: 100%;\n  table-layout: fixed;/, "so a long cell can't squeeze a header to a letter a line");
});

test("the app shows From Claude and asks for the cards only while the features list says canvas", () => {
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(app, /@property \{boolean\} \[canvas\]/);
  assert.match(app, /showCanvasCard\(features\.canvas === true\);/);
  assert.deepEqual(wiringProblems("canvas-card", "canvas", "loadCanvasCards"), []);
  assert.equal([...app.matchAll(/loadCanvasCards\(\)/g)].length, 1);
  assert.match(index, /<section id="canvas-card" class="card" aria-labelledby="canvas-heading" hidden>\n\s+<h2 id="canvas-heading" class="card-label">From Claude<\/h2>/);
});

test("the phone draws a picture as an img of the hub's address, and keeps the same img across redraws so a timer's tick never fetches it again", () => {
  const part = { type: "image", mime: "image/png", picture: "/canvas/picture/claude-code/room-plan/0?v=1", width: 4, height: 3, alt: "A floor plan", caption: "Room plan", credit: "A made-up site" };
  const pictured = { ...shopping, from: /** @type {const} */ ("claude-code"), id: "room-plan", body: { parts: [part, { type: "timer", label: "Tea", durationSeconds: 60 }] } };
  const node = cardNode(phoneView(pictured, 0, 0, newCardState(pictured)));
  assert.deepEqual(node.children?.[1]?.children?.[0], { tag: "figure", class: "cv-picture cv-pic-5", children: [{ tag: "img", class: "cv-picture-box", attrs: { src: "/api/canvas/picture/claude-code/room-plan/0?v=1", alt: "A floor plan", width: "4", height: "3", decoding: "async" } }, { tag: "figcaption", class: "cv-picture-words", children: [{ tag: "span", class: "cv-caption", text: "Room plan" }, { tag: "span", class: "cv-credit", text: "A made-up site" }] }] });
  const make = maker();
  /** @type {{ before: Map<string, Element>, now: Map<string, Element> }} */
  const first = { before: new Map(), now: new Map() };
  /** @param {Fake} one @returns {Fake[]} */
  const flat = (one) => [one, ...one.children.flatMap(flat)];
  const imgOf = (/** @type {Element} */ made) => flat(/** @type {Fake} */ (/** @type {unknown} */ (made))).find((one) => one.tag === "img");
  const one = imgOf(build(node, /** @type {never} */ (make), () => {}, first));
  const second = { before: first.now, now: new Map() };
  const two = imgOf(build(cardNode(phoneView(pictured, 0, 5_000, newCardState(pictured))), /** @type {never} */ (make), () => {}, second));
  assert.ok(one !== undefined && one === two, "the same element, moved into the new drawing");
  const third = { before: new Map(), now: new Map() };
  assert.notEqual(imgOf(build(node, /** @type {never} */ (make), () => {}, third)), one, "a picture it hasn't drawn is a new element");
  assert.deepEqual(partNode({ type: "image", src: "", alt: "A plan", caption: "Plan", credit: "", lines: 6, width: 0, height: 0 }).children?.[0], { tag: "p", class: "cv-picture-box cv-picture-gone", text: "A plan" });
  assert.equal(partNode({ ...part, type: "image", src: "/api/canvas/picture/jarvis/x/0?v=1", credit: "", lines: 6, width: 0, height: 0 }).children?.[0]?.attrs?.width, undefined, "no size, no size attributes");
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(css, /\.cv-phone-card \.cv-picture-box \{[^}]*align-self: flex-start;\n  width: auto;\n  height: auto;\n  max-width: 100%;\n  max-height: 220px;[^}]*object-fit: contain;/);
  const source = readFileSync(new URL("./canvas-phone.js", import.meta.url), "utf8");
  assert.match(source, /const pictures = \{ before: phone\.pictures, now: new Map\(\) \};\n  part\("canvas-list"\)\.replaceChildren\(\.\.\.views\.map\(\(view, index\) => build\(cardNode\(view\), document, \(tap\) => void tapCard\(index, tap\), pictures\)\)\);\n  phone\.pictures = pictures\.now;/);
});

test("what came of an answer is said even when the cards were read again while it was on its way", async () => {
  /** @type {(value: any) => void} */
  let answer = () => undefined;
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/canvas": { cards: [shopping] }, "POST /api/canvas/answer": () => new Promise((done) => (answer = done)) } });
  await page.open("jarvis/claude");
  const list = page.byId("canvas-list");
  await page.click(list.querySelector(".cv-check"));
  const before = page.asked("/api/canvas");
  await page.pass(31_000, 5_000);
  assert.ok(page.asked("/api/canvas") > before, "the cards were read again meanwhile");
  answer(replied(409, { error: "not up" }));
  await page.settle();
  assert.deepEqual([list.querySelector(".cv-check").getAttribute("aria-pressed"), list.querySelector(".cv-sent")?.textContent], ["true", "Not sent: the card isn't on the wall now"]);
});
