// @ts-check
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { applyTap, captionedBox, captionedLook, cardKey, cardMostHeight, cardView, changeText, chartView, clockText, fitClasses, fitFor, imageView, isShownCard, lineCharsFor, mostMoving, newCardState, numberText, numberView, partView, phoneSizes, pictureLines, pictureSrc, readPhoneCards, sentNote, tapTargets, timerLeftMs, wallSizes } from "./canvas-card.js";

/**
 * @typedef {import("./canvas-card.js").ShownCard} ShownCard
 * @typedef {import("./canvas-card.js").Part} Part
 */

const examples = new URL("../.claude/skills/wall/examples/", import.meta.url);
const clock = { startedAt: 1_000_000, now: 1_000_000 };

/**
 * @param {Part[]} parts
 * @param {Part[]} [beside]
 * @returns {ShownCard}
 */
function card(parts, beside) {
  return { from: "claude-code", id: "test-card", title: "Test card", private: false, seconds: 120, ageMs: 0, body: beside === undefined ? { parts } : { parts, beside } };
}

/**
 * @param {Part} part
 * @param {Partial<import("./canvas-card.js").CardState>} [state]
 */
function view(part, state = {}) {
  return partView(part, wallSizes.full, wallSizes, { ...newCardState(card([part])), ...state }, clock);
}

const quiz = { type: "quiz", questions: [{ id: "q1", question: "How many bits\nin a byte?", options: [{ text: "4", feedback: "A nibble." }, { text: "8", feedback: "Yes." }, { text: "16" }], correct: 1, explain: "A byte is 8 bits." }, { id: "q2", question: "And a nibble?", options: [{ text: "4" }, { text: "2" }], correct: 0, explain: "Half a byte." }] };
const steps = { type: "steps", steps: [{ heading: "One", text: "First" }, { heading: "Two", text: "Second", list: ["A", "B"] }, { heading: "Three", text: "Third", number: { value: 5, label: "Volts" } }] };

test("the hub's real answers are taken, and anything odd is refused, so a bad answer can't break the page", () => {
  for (const name of readdirSync(examples).filter((one) => one.endsWith(".json"))) {
    const envelope = JSON.parse(readFileSync(new URL(name, examples), "utf8"));
    const shown = { from: envelope.from, id: envelope.id, title: envelope.title, private: envelope.private, seconds: envelope.seconds, ageMs: 1500, body: envelope.body };
    assert.ok(isShownCard(shown), name);
  }
  const good = card([{ type: "text", text: "Hi" }]);
  assert.deepEqual(readPhoneCards({ cards: [good] }), [good]);
  assert.deepEqual(readPhoneCards({ cards: [] }), []);
  for (const bad of [null, [], {}, { ...good, from: "phil" }, { ...good, id: "../x" }, { ...good, title: "x".repeat(61) }, { ...good, private: "no" }, { ...good, ageMs: Number.NaN }, { ...good, body: { parts: [] } }, { ...good, body: { parts: [{ text: "no type" }] } }, { ...good, body: { parts: Array(7).fill({ type: "text" }) } }, { ...good, body: { parts: [{ type: "text" }], beside: [{}] } }]) assert.equal(isShownCard(bad), false, JSON.stringify(bad));
  const astral = { ...good, title: `Week ${"\u{1F4C8}".repeat(55)}` };
  assert.equal(astral.title.length, 115);
  assert.ok(isShownCard(astral), "a title is counted in characters, as the hub counts it, so 60 emoji are 60, not 120");
  assert.equal(isShownCard({ ...good, title: "\u{1F4C8}".repeat(61) }), false);
  assert.deepEqual(readPhoneCards({ cards: [good, { ...good, from: "x" }, astral] }), [good, astral], "one odd card is left out on its own; the rest of the list still shows");
  assert.equal(readPhoneCards({ cards: Array(13).fill(good) }), null);
});

test("headings, text and notes keep their words and line breaks, never anything else", () => {
  assert.deepEqual(view({ type: "heading", text: "Heading" }), { type: "heading", text: "Heading" });
  assert.deepEqual(view({ type: "text", text: "Back at 6.\nDinner is in the oven." }), { type: "text", lines: ["Back at 6.", "Dinner is in the oven."] });
  assert.deepEqual(view({ type: "note", text: "From the queue." }), { type: "note", lines: ["From the queue."] });
  assert.deepEqual(view({ type: "text", text: "<b>tags</b> & stay as words" }), { type: "text", lines: ["<b>tags</b> & stay as words"] });
});

test("a number keeps every digit, groups thousands, and its arrow and change are coloured by which way is good", () => {
  assert.equal(numberText(3166), "3,166");
  assert.equal(numberText(1234567.125), "1,234,567.125", "never rounded");
  assert.equal(numberText(-0.5), "−0.5");
  assert.equal(numberText(1e15), "1,000,000,000,000,000");
  assert.equal(numberText(1e-7), "1e-7");
  assert.equal(changeText(4), "+4");
  assert.equal(changeText(-3.5), "−3.5");
  assert.equal(changeText(0), "0");
  assert.deepEqual(numberView({ type: "number", value: 3166, label: "API tests passing", trend: "up", change: 4, changeLabel: "since yesterday (3162)", good: "up" }), { type: "number", value: "3,166", unit: "", label: "API tests passing", arrow: "↑", change: "+4", changeLabel: "since yesterday (3162)", tone: "good", note: "" });
  assert.equal(numberView({ type: "number", value: 5, label: "Disk", trend: "up", good: "down" }).tone, "bad");
  assert.equal(numberView({ type: "number", value: 5, label: "Disk", trend: "down", good: "down" }).tone, "good");
  assert.equal(numberView({ type: "number", value: 5, label: "Disk", trend: "flat", good: "down" }).tone, "flat");
  assert.equal(numberView({ type: "number", value: 5, label: "Disk", trend: "up" }).tone, "plain", "without good, no colour judgement");
  assert.deepEqual([numberView({ type: "number", value: 5, label: "Disk", change: -2, good: "up" }).arrow, numberView({ type: "number", value: 5, label: "Disk", change: -2, good: "up" }).tone], ["↓", "bad"], "the change's sign gives the trend when there's none");
  assert.deepEqual(numberView({ type: "number", value: 5, label: "Disk" }), { type: "number", value: "5", unit: "", label: "Disk", arrow: "", change: "", changeLabel: "", tone: "plain", note: "" });
});

test("lists, tables and checklists say how many more, and empty table cells stay empty", () => {
  assert.deepEqual(view({ type: "list", items: ["Scarf", "Tickets"], more: 4 }), { type: "list", items: ["Scarf", "Tickets"], ordered: false, more: "and 4 more" });
  assert.deepEqual(view({ type: "list", items: ["One"], ordered: true }), { type: "list", items: ["One"], ordered: true, more: "" });
  assert.deepEqual(view({ type: "list", items: ["One"], more: 1200 }), { type: "list", items: ["One"], ordered: false, more: "and 1,200 more" });
  assert.deepEqual(view({ type: "table", columns: ["Job", "Done"], rows: [["Cable clip", ""], ["", "Queued"]] }), { type: "table", columns: ["Job", "Done"], rows: [["Cable clip", ""], ["", "Queued"]], more: "" });
  assert.deepEqual(view({ type: "table", columns: ["A", "B"], rows: [["only one"]] }), { type: "table", columns: ["A", "B"], rows: [["only one", ""]], more: "" }, "a short row is padded, never shifted");
  assert.deepEqual(view({ type: "checklist", items: [{ id: "keys", text: "Keys", done: false }, { id: "water", text: "Water", done: true }], more: 2 }), { type: "checklist", items: [{ id: "keys", text: "Keys", done: false }, { id: "water", text: "Water", done: true }], more: "and 2 more" });
});

test("a line chart breaks at a null and draws a lone reading as a dot; the unit sits on the axis and the labels are 22px", () => {
  const chart = chartView({ chart: "line", unit: "°C", labels: ["08:00", "10:00", "12:00", "14:00", "16:00"], series: [{ name: "Bedroom", values: [18.5, 19, null, 20.5, null] }], note: "12:00 is missing." }, wallSizes.full, wallSizes);
  assert.equal(chart.series[0]?.paths.length, 1, "one run of two readings");
  assert.equal(chart.series[0]?.dots.length, 3, "every real reading is a dot, the one after the gap too");
  assert.equal(chart.gaps, 2);
  assert.deepEqual([chart.unit, chart.note, chart.font, chart.width, chart.height], ["°C", "12:00 is missing.", 22, 1152, 190]);
  assert.deepEqual(chart.xLabels.map((label) => label.text), ["08:00", "10:00", "12:00", "14:00", "16:00"]);
  assert.deepEqual(chart.grid.map((tick) => tick.text), ["18", "19", "20", "21"]);
  assert.deepEqual(chart.legend, [], "one series needs no legend");
  for (const label of chart.xLabels) assert.ok(label.x - 2.5 * 0.6 * chart.font >= 0 && label.x + 2.5 * 0.6 * chart.font <= chart.width, `${label.text} stays inside the chart`);
  const all = chartView({ chart: "line", labels: ["a", "b"], series: [{ name: "x", values: [null, 3] }] }, 400, wallSizes);
  assert.deepEqual([all.series[0]?.paths, all.series[0]?.dots.length], [[], 1]);
});

test("bars start from zero, a negative bar hangs below it, a null leaves a gap, and up to three series get a legend", () => {
  const chart = chartView({ chart: "bar", labels: ["Mon", "Tue", "Wed"], series: [{ name: "In", values: [2, null, 4] }, { name: "Out", values: [-1, 1, 0] }] }, wallSizes.beside, wallSizes);
  const zero = chart.grid.find((tick) => tick.text === "0");
  assert.ok(zero !== undefined);
  assert.equal(chart.series[0]?.bars.length, 2);
  const below = chart.series[1]?.bars[0];
  assert.ok(below !== undefined && Math.abs(below.y - zero.y) < 0.2, "a negative bar starts at zero and goes down");
  assert.deepEqual(chart.legend, [{ name: "In", tone: "s1" }, { name: "Out", tone: "s2" }]);
  const many = chartView({ chart: "line", labels: Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, "0")}:00`), series: [1, 2, 3].map((k) => ({ name: `S${k}`, values: Array.from({ length: 24 }, (_, i) => i * k) })) }, wallSizes.main, wallSizes);
  assert.ok(many.xLabels.length < 24 && many.xLabels.length >= 4, `labels are thinned so they don't overlap: ${many.xLabels.length}`);
  const gaps = many.xLabels.slice(1).map((label, at) => label.x - (many.xLabels[at]?.x ?? 0));
  for (const gap of gaps) assert.ok(gap >= 5 * 0.6 * many.font + many.font * 0.9, String(gap));
  assert.deepEqual(many.series.map((one) => one.tone), ["s1", "s2", "s3"]);
});

test("the wall's chart and text sizes stay at 18px or more, even shrunk under Jarvis's caption, and the phone's chart is sized for the phone", () => {
  assert.ok(wallSizes.font * captionedLook.scale >= 18);
  assert.equal(wallSizes.full, 1152);
  assert.equal(wallSizes.main + 32 + wallSizes.beside, wallSizes.full, "two columns and their gap fill the card");
  assert.equal(cardMostHeight, 540);
  assert.ok(phoneSizes.full < 400 && phoneSizes.font >= 12);
  const css = readFileSync(new URL("./wall-canvas.css", import.meta.url), "utf8");
  for (const size of css.matchAll(/font-size: (\d+)px/g)) assert.ok(Number(size[1]) * captionedLook.scale >= 18, `${size[0]} stays 18px or more under the caption`);
  for (const fit of fitClasses) assert.match(css, new RegExp(`body\\.captioned \\.${fit} \\.cv-frame`), `${fit} isn't shrunk under the caption, so its text stays 18px or more`);
  assert.match(css, /\.cv-holder\.cv-fit-3 \{\n  --cv-body: 18px;\n  --cv-small: 18px;\n\}/, "the tightest fit is still 18px");
});

test("a timer counts down to its time, or for its seconds from when the card first showed, and says its done words at zero", () => {
  const at = Date.parse("2027-01-15T19:58:30Z");
  const until = { type: "timer", label: "Film night", until: "2027-01-15T20:00:00Z", doneText: "Film time" };
  assert.equal(timerLeftMs(until, 0, at), 90_000);
  assert.deepEqual(partView(until, 600, wallSizes, newCardState(card([until])), { startedAt: 0, now: at }), { type: "timer", label: "Film night", clock: "1:30", done: false, doneText: "Film time" });
  assert.deepEqual(partView(until, 600, wallSizes, newCardState(card([until])), { startedAt: 0, now: at + 90_000 }), { type: "timer", label: "Film night", clock: "0:00", done: true, doneText: "Film time" });
  const tea = { type: "timer", label: "Tea", durationSeconds: 240 };
  assert.equal(timerLeftMs(tea, 1_000_000, 1_000_000 + 60_000), 180_000);
  assert.deepEqual(partView(tea, 600, wallSizes, newCardState(card([tea])), { startedAt: 1_000_000, now: 1_000_000 + 250_000 }), { type: "timer", label: "Tea", clock: "0:00", done: true, doneText: "Time's up" });
  assert.equal(clockText(59_001), "1:00", "whole seconds, rounded up, so it never shows 0:00 early");
  assert.equal(clockText(3_600_000), "1:00:00");
  assert.equal(clockText(90_061_000), "1 day 01:01:01");
  assert.equal(clockText(3 * 86_400_000 + 5_000), "3 days 00:00:05");
  assert.equal(clockText(-5), "0:00");
});

test("only an unfinished timer moves, never more than nine things, and nothing else on a card moves", () => {
  const tea = { type: "timer", label: "Tea", durationSeconds: 60 };
  assert.equal(cardView(card([{ type: "text", text: "Hi" }]), newCardState(card([])), clock, wallSizes).moving, 0);
  assert.equal(cardView(card([tea]), newCardState(card([tea])), clock, wallSizes).moving, 1);
  assert.equal(cardView(card([tea]), newCardState(card([tea])), { startedAt: 0, now: 61_000 }, wallSizes).moving, 0);
  assert.equal(mostMoving, 9);
  const css = readFileSync(new URL("./wall-canvas.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /animation|@keyframes/, "no animation of its own: the timer's digits change once a second");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n  \.cv-frame \{\n    transition: none;/, "and with reduced motion the move out of the caption's way is instant");
  assert.equal([...css.matchAll(/transition:/g)].length, 2, "the one move, and turning it off");
});

test("a checklist tick flips the item and answers with it; a button answers once and stays picked", () => {
  const list = { type: "checklist", items: [{ id: "keys", text: "Keys", done: false }, { id: "water", text: "Water", done: true }] };
  const one = card([list]);
  const ticked = applyTap(one, newCardState(one), { kind: "tick", item: "keys" });
  assert.deepEqual(ticked.answer, { from: "claude-code", id: "test-card", answer: { type: "checklist", item: "keys", done: true } });
  assert.deepEqual(applyTap(one, ticked.state, { kind: "tick", item: "water" }).answer?.answer, { type: "checklist", item: "water", done: false });
  assert.deepEqual(applyTap(one, newCardState(one), { kind: "tick", item: "nope" }), { state: newCardState(one), answer: null });
  const choice = card([{ type: "buttons", prompt: "Now?", buttons: [{ id: "now", label: "Now" }, { id: "later", label: "Later" }] }]);
  const picked = applyTap(choice, newCardState(choice), { kind: "button", button: "later" });
  assert.deepEqual(picked.answer?.answer, { type: "buttons", button: "later" });
  assert.deepEqual(partView(choice.body.parts[0] ?? { type: "x" }, 600, wallSizes, picked.state, clock), { type: "buttons", prompt: ["Now?"], buttons: [{ id: "now", label: "Now", picked: false }, { id: "later", label: "Later", picked: true }] });
  assert.equal(applyTap(choice, newCardState(choice), { kind: "button", button: "never" }).answer, null);
});

test("a quiz pick shows that option's feedback and the explanation, sends right as the screen sees it, and moves on to the next question", () => {
  const one = card([quiz]);
  const start = newCardState(one);
  const open = partView(quiz, 600, wallSizes, start, clock);
  assert.ok(open.type === "quiz");
  assert.deepEqual([open.count, open.question, open.options.map((option) => option.state), open.answered, open.next], ["Question 1 of 2", ["How many bits", "in a byte?"], ["open", "open", "open"], false, ""]);
  const wrong = applyTap(one, start, { kind: "pick", choice: 0 });
  assert.deepEqual(wrong.answer?.answer, { type: "quiz", question: "q1", choice: 0, right: false });
  const shown = partView(quiz, 600, wallSizes, wrong.state, clock);
  assert.ok(shown.type === "quiz");
  assert.deepEqual([shown.verdict, shown.feedback, shown.explain, shown.tone, shown.next], ["4 isn't it: the answer is 8", ["A nibble."], ["A byte is 8 bits."], "bad", "Next question"]);
  assert.deepEqual(shown.options.map((option) => option.state), ["picked-wrong", "right", "shut"]);
  assert.equal(applyTap(one, wrong.state, { kind: "pick", choice: 1 }).answer, null, "one pick a question");
  const next = applyTap(one, wrong.state, { kind: "next-question" });
  assert.equal(next.answer, null, "moving on sends nothing");
  const right = applyTap(one, next.state, { kind: "pick", choice: 0 });
  assert.deepEqual(right.answer?.answer, { type: "quiz", question: "q2", choice: 0, right: true });
  const last = partView(quiz, 600, wallSizes, right.state, clock);
  assert.ok(last.type === "quiz");
  assert.deepEqual([last.verdict, last.feedback, last.tone, last.next], ["4 is right", [], "good", "Finish"]);
  const done = applyTap(one, right.state, { kind: "next-question" });
  const summary = partView(quiz, 600, wallSizes, done.state, clock);
  assert.ok(summary.type === "quiz");
  assert.deepEqual([summary.summary, summary.next], ["1 of 2 right", ""]);
  assert.equal(applyTap(one, start, { kind: "pick", choice: 9 }).answer, null);
});

test("steps move with Next, which answers, and Back, which doesn't; past the last is finished", () => {
  const one = card([steps]);
  let state = newCardState(one);
  const first = partView(steps, 600, wallSizes, state, clock);
  assert.ok(first.type === "steps");
  assert.deepEqual([first.count, first.heading, first.back, first.next, first.extra], ["Step 1 of 3", "One", false, "Next", null]);
  const next = applyTap(one, state, { kind: "step", to: 1 });
  assert.deepEqual(next.answer?.answer, { type: "steps", step: 1, finished: false });
  state = next.state;
  const second = partView(steps, 600, wallSizes, state, clock);
  assert.ok(second.type === "steps");
  assert.deepEqual([second.back, second.extra], [true, { type: "list", items: ["A", "B"], ordered: false, more: "" }]);
  const back = applyTap(one, state, { kind: "step", to: 0 });
  assert.equal(back.answer, null);
  assert.equal(back.state.step, 0);
  state = applyTap(one, applyTap(one, back.state, { kind: "step", to: 1 }).state, { kind: "step", to: 2 }).state;
  const third = partView(steps, 600, wallSizes, state, clock);
  assert.ok(third.type === "steps");
  assert.deepEqual([third.next, third.extra?.type], ["Done", "number"]);
  const finished = applyTap(one, state, { kind: "step", to: 3 });
  assert.deepEqual(finished.answer?.answer, { type: "steps", step: 2, finished: true });
  const end = partView(steps, 600, wallSizes, finished.state, clock);
  assert.ok(end.type === "steps");
  assert.deepEqual([end.finished, end.next, end.back], [true, "", false], "a Back that would do nothing isn't there");
  assert.equal(applyTap(one, finished.state, { kind: "step", to: 3 }).answer, null);
});

test("the card's view has its title, who sent it in words, both columns at their widths, and the last tap's result", () => {
  const two = card([{ type: "chart", chart: "bar", labels: ["a"], series: [{ name: "x", values: [1] }] }], [{ type: "chart", chart: "bar", labels: ["a"], series: [{ name: "x", values: [1] }] }]);
  const shown = cardView(two, { ...newCardState(two), note: sentNote(200) }, clock, wallSizes);
  assert.deepEqual([shown.title, shown.by, shown.note], ["Test card", "From Claude Code", "Sent"]);
  assert.deepEqual([shown.main[0]?.type === "chart" && shown.main[0].width, shown.beside[0]?.type === "chart" && shown.beside[0].width], [wallSizes.main, wallSizes.beside]);
  assert.equal(cardView({ ...two, from: "jarvis" }, newCardState(two), clock, wallSizes).by, "From Jarvis");
  assert.deepEqual([409, 403, 404, 500, 0].map(sentNote), ["Not sent: the card isn't on the wall now", "Not sent: it's private while guests are here", "Not sent: the card has gone", "Not sent: the hub didn't take it", "Not sent: the hub didn't take it"]);
  assert.notEqual(cardKey(two), cardKey({ ...two, title: "Other" }));
  assert.notEqual(cardKey(two), cardKey({ ...two, body: { parts: [{ type: "text", text: "x" }] } }));
  assert.equal(cardKey(two), cardKey({ ...two, ageMs: 9999 }), "the same card read again keeps its taps");
});

test("the remote's pointer gets a target for each tappable thing only while the card page shows, shrunk with it under the caption", () => {
  const found = [{ key: "item:keys", box: { left: 100, top: 200, width: 300, height: 31 } }, { key: "option:2", box: { left: 640, top: 28, width: 10, height: 10 } }, { key: "javascript:x", box: { left: 0, top: 0, width: 10, height: 10 } }, { key: "step-next", box: { left: 0, top: 0, width: 0, height: 0 } }];
  assert.deepEqual(tapTargets(false, false, found), [], "closed, none: the pointer can't reach a card that isn't showing");
  assert.deepEqual(tapTargets(true, false, found).map((one) => one.key), ["item:keys", "option:2"], "unknown keys and hidden buttons are left out");
  assert.deepEqual(tapTargets(true, true, found)[1]?.box, { left: 640, top: 28, width: 10 * captionedLook.scale, height: 10 * captionedLook.scale }, "the scale's own point stays put");
  assert.deepEqual(captionedBox({ left: 40, top: 128, width: 100, height: 50 }, true), { left: 640 - 600 * 0.82, top: 28 + 100 * 0.82, width: 82, height: 41 });
  assert.deepEqual(captionedBox({ left: 40, top: 128, width: 100, height: 50 }, false), { left: 40, top: 128, width: 100, height: 50 });
});

test("a card that doesn't fit is drawn a step smaller, down to 18px and no further", () => {
  assert.equal(fitFor(() => false), "");
  assert.equal(fitFor((fit) => fit === ""), "cv-fit-1");
  assert.equal(fitFor((fit) => fit !== "cv-fit-3"), "cv-fit-3");
  assert.equal(fitFor(() => true), "cv-fit-3", "past the last step it stays at 18px rather than shrinking further");
});

test("a picture is named by the hub's own address only, so an odd or outside address draws no picture", () => {
  assert.equal(pictureSrc("/wall/canvas/picture/room-plan/0?v=3"), "/api/wall/canvas/picture/room-plan/0?v=3");
  assert.equal(pictureSrc("/canvas/picture/claude-code/room-plan/1?v=12"), "/api/canvas/picture/claude-code/room-plan/1?v=12");
  assert.equal(pictureSrc("/canvas/picture/jarvis/a/0?v=1"), "/api/canvas/picture/jarvis/a/0?v=1");
  for (const odd of [undefined, 5, "", "https://example.invalid/x.png", "//example.invalid/x.png", "data:image/png;base64,iVBORw0KGgo=", "/wall/canvas/picture/room-plan/2?v=3", "/wall/canvas/picture/room-plan/0", "/wall/canvas/picture/room-plan/0?v=0", "/wall/canvas/picture/Room/0?v=1", "/canvas/picture/someone/x/0?v=1", "/wall/canvas/picture/../media/0?v=1", "/wall/canvas/picture/room-plan/0?v=1&x=2", "/api/wall/canvas/picture/room-plan/0?v=1", "javascript:alert(1)"]) assert.equal(pictureSrc(odd), "", String(odd));
});

test("a picture's view is its address, alt text, caption and credit, with the fit budget's 7 lines shared between the picture and its words", () => {
  const part = { type: "image", mime: "image/png", picture: "/wall/canvas/picture/room-plan/0?v=1", width: 1200, height: 600, alt: "A floor plan", caption: "Room plan, the current layout" };
  assert.deepEqual(view(part), { type: "image", src: "/api/wall/canvas/picture/room-plan/0?v=1", alt: "A floor plan", caption: "Room plan, the current layout", credit: "", lines: 6, width: 1200, height: 600 });
  for (const [width, height] of [[0, 600], [1200, 2401], [1.5, 2], ["1200", 600], [undefined, undefined]]) assert.deepEqual([imageView({ ...part, width, height }, 60).width, imageView({ ...part, width, height }, 60).height], [0, 0], `${width} by ${height} isn't a size the hub sends`);
  assert.equal(/** @type {import("./canvas-card.js").ImageView} */ (view({ ...part, credit: "A made-up site" })).lines, 5, "a credit takes another");
  assert.deepEqual(pictureLines, { budget: 7, least: 3 });
  assert.equal(imageView({ ...part, caption: "x".repeat(61) }, 60).lines, 5, "a caption of two lines takes one from the picture");
  assert.equal(imageView({ ...part, caption: "x".repeat(120), credit: "y".repeat(60) }, 28).lines, 3, "never under 3 lines, however long the words beside");
  assert.equal(imageView({ ...part, caption: "x".repeat(120) }, 60).lines, 5);
  assert.equal(lineCharsFor(wallSizes.full, wallSizes), 60);
  assert.equal(lineCharsFor(wallSizes.main, wallSizes), 28);
  assert.equal(lineCharsFor(wallSizes.beside, wallSizes), 28);
  const beside = cardView(card([{ type: "text", text: "Hi" }], [{ ...part, caption: "Memory use, last 7 days" }]), newCardState(card([])), clock, wallSizes);
  assert.deepEqual(beside.beside[0], { type: "image", src: "/api/wall/canvas/picture/room-plan/0?v=1", alt: "A floor plan", caption: "Memory use, last 7 days", credit: "", lines: 6, width: 1200, height: 600 });
  assert.equal(beside.moving, 0, "a picture never moves");
  assert.equal(/** @type {import("./canvas-card.js").ImageView} */ (view({ ...part, picture: "data:image/png;base64,AAAA" })).src, "");
});

test("a step's picture is drawn inside its step like the part, and a card with pictures keeps its taps while it's the same card", () => {
  const picture = { mime: "image/jpeg", picture: "/wall/canvas/picture/how-to/0?v=2", width: 5, height: 2, alt: "The back of the box", caption: "The back" };
  const steps = { type: "steps", steps: [{ heading: "Find the input", text: "It's on the back.", image: picture }, { heading: "Press it", text: "Once." }] };
  const shown = /** @type {import("./canvas-card.js").StepsView} */ (view(steps));
  assert.deepEqual(shown.extra, { type: "image", src: "/api/wall/canvas/picture/how-to/0?v=2", alt: "The back of the box", caption: "The back", credit: "", lines: 6, width: 5, height: 2 });
  assert.equal(/** @type {import("./canvas-card.js").StepsView} */ (view(steps, { step: 1 })).extra, null);
  const one = card([steps]);
  assert.equal(cardKey(one), cardKey({ ...one, ageMs: 5000 }));
  assert.notEqual(cardKey(one), cardKey(card([{ ...steps, steps: [{ ...steps.steps[0], image: { ...picture, picture: "/wall/canvas/picture/how-to/0?v=3" } }, steps.steps[1]] }])), "sent again, the new address is a new card");
});

test("a picture leaves its caption and credit the lines the format counts for them, the credit wrapping like the caption", () => {
  const thirty = "x".repeat(30);
  assert.equal(imageView({ caption: thirty, credit: thirty }, 28).lines, 3, "2 lines each with beside, so the picture gets the floor of 3 and the part is 7");
  assert.equal(imageView({ caption: "Plan", credit: thirty }, 60).lines, 5);
  assert.equal(imageView({ caption: "W".repeat(41), credit: "" }, 60).lines, 5, "wide letters count by their width, as the format counts them");
});
