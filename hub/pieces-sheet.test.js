// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pageEvent } from "./page-dom.js";
import { pageReplies } from "./page-replies.js";
import { openPage, replied } from "./page-rig.js";
import { halfTypedWords } from "./half-typed.js";
import { againWords, askingWords, askWords, bareStep, cutWords, doneMost, gettingWords, holdChoices, isPiecesReply, joinedWords, leftWords, lookAgainMs, makersMost, mostSteps, movedStep, movedWords, noStepsWords, notLoadedWords, offWords, onWallWords, otherStepWords, replaceWords, roughWords, saidForMs, sayMost, shotsHook, stillWritingWords, tooManyWords, unsureWords, usedUpWords, wayChoices, whereChoices, whoWrote, writtenWords } from "./pieces-sheet.js";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const source = readFileSync(new URL("./pieces-sheet.js", import.meta.url), "utf8");
const hostile = '<img src=x onerror="alert(1)">';
const id = "0000000a";
const pieces = [{ id: "p1", name: "box", size: [60, 40, 25], look: "60 by 40 mm, 25 mm tall as printed" }, { id: "p2", name: "lid", size: [60, 40, 3], look: "60 by 40 mm, 3 mm tall as printed" }, { id: "p3", name: "hinge pin", size: [56, 3, 3], look: "56 by 3 mm, 3 mm tall as printed" }];
const steps = [{ say: "Stand the box on the desk.", done: "It sits flat.", pieces: ["p1"], on: null, where: "start", way: "as-printed", holds: "rest", how: "The box, the way up it was printed." }, { say: "Put the lid on.", done: "It lies flat.", pieces: ["p2"], on: "p1", where: "above", way: "as-printed", holds: "rest", how: "On top of the box. It just sits there." }];
const claude = { on: true, working: false, failed: null, today: 1, most: 60 };
const blank = { id, title: "Hinge box", places: "rough", joined: false, tooMany: null, pieces, steps: null, by: null, edited: false, sure: null, left: [], open: null, claude };
const written = { ...blank, steps, by: "claude", sure: "medium", left: ["p3"] };
const model = { id, title: "Hinge box", author: null, licence: "Your own", source: null, ref: null, origin: "own", added: "2026-12-22T10:00:00.000Z", remixOf: null, type: "3mf", sliced: false, plates: [], bytes: 2048, picture: null };

/**
 * @param {Record<string, unknown>} replies
 * @param {{ writes?: () => Promise<unknown>, shows?: string[], opens?: (canvas: any, id: string, options: any) => Promise<unknown>, motion?: "on" | "reduced" }} [how]
 */
async function sheet(replies, how = {}) {
  /** @type {any} */
  const viewer = { show: (/** @type {number} */ step, /** @type {string} */ way) => void how.shows?.push(`${id} ${step} ${way}`), close: () => void how.shows?.push("gone") };
  /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (globalThis))[shotsHook] = async () => ({
    openShower: how.opens ?? (async () => viewer),
    writeSteps: how.writes ?? (async () => ({ ok: true })),
  });
  const page = await openPage({ features: { circuitsPhotoCheck: true, modes: true }, ...(how.motion === undefined ? {} : { motion: how.motion }), replies: { ...pageReplies(), "/api/model-library": { guest: false, models: [model], room: { bytes: 2048, mostBytes: 4e9, models: 1, mostModels: 500, full: false } }, ...replies } });
  await page.open("workshop/models");
  page.byId("modellib-rows").querySelectorAll("li")[0].querySelector("button").click();
  await page.settle();
  const open = async () => {
    page.byId("modellib-together").click();
    await page.pass(200, 10);
  };
  return Object.assign(page, { openSheet: open, viewer });
}

test("the hub's reply is taken only as it should be", () => {
  assert.ok(isPiecesReply(blank) && isPiecesReply(written));
  for (const bad of [null, {}, { ...blank, id: "x" }, { ...blank, pieces: [] }, { ...blank, places: "maybe" }, { ...blank, pieces: [{ ...pieces[0], id: "one" }] }, { ...written, left: ["p9"] }, { ...written, steps: [{ ...steps[0], pieces: ["p9"] }] }, { ...written, steps: [{ ...steps[0], where: "there" }] }, { ...written, steps: [{ ...steps[0], url: "x" }] }, { ...written, steps: [] }, { ...blank, claude: { on: "yes" } }]) assert.equal(isPiecesReply(bad), false, JSON.stringify(bad)?.slice(0, 80));
});

test("the choices he has for a step are the hub's own lists, word for word, and the limits are the same", () => {
  const api = readFileSync(new URL("../api/src/modules/pieces/steps.ts", import.meta.url), "utf8");
  /** @param {string} name */
  const listed = (name) => [...(new RegExp(`export const ${name} = \\[([^\\]]*)\\]`).exec(api)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((one) => one[1]).sort();
  assert.deepEqual([whereChoices, wayChoices, holdChoices].map((choices) => choices.map(([key]) => key).sort()), [listed("wheres"), listed("ways"), listed("holdings")]);
  assert.match(api, new RegExp(`export const mostSteps = ${mostSteps};`));
  const guides = readFileSync(new URL("../api/src/modules/guides/guides.ts", import.meta.url), "utf8");
  assert.ok(guides.includes(`export const sayMost = ${sayMost};`) && guides.includes(`export const doneMost = ${doneMost};`));
  assert.ok(html.includes(`id="pieces-words" class="design-text" maxlength="${makersMost}"`));
});

test("what's on the sheet says who wrote it, how sure, and what's left out", () => {
  const reply = /** @type {any} */ (written);
  assert.deepEqual([whoWrote(reply), whoWrote({ ...reply, sure: "low" }), whoWrote({ ...reply, by: "hand" }), leftWords(reply), leftWords(/** @type {any} */ (blank))], [writtenWords, unsureWords, "", "Not in any step yet: hinge pin.", ""]);
  const cut = [{ ...steps[0], say: "Stand the box on the desk with\u2026" }, { ...steps[1], done: "It lies\u2026" }];
  assert.deepEqual([cutWords(reply), cutWords({ ...reply, steps: [cut[0], steps[1]] }), cutWords({ ...reply, steps: cut }), cutWords({ ...reply, steps: cut, by: "hand" })], ["", "Step 1 was too long to keep whole, so it stops at the three dots. Tap Change to finish it.", "Steps 1 and 2 were too long to keep whole, so they stop at the three dots. Tap Change to finish them.", ""]);
  const list = /** @type {any} */ (steps);
  assert.deepEqual([movedStep(list, 1, -1).map((one) => one.say), movedStep(list, 0, -1).map((one) => one.say)], [[steps[1].say, steps[0].say], [steps[0].say, steps[1].say]]);
  assert.deepEqual(Object.keys(bareStep(list[0])).sort(), ["done", "holds", "on", "pieces", "say", "way", "where"]);
});

test("a model in several pieces has Put it together on its sheet; one in a single piece says nothing", async () => {
  const several = await sheet({ [`/api/pieces/${id}`]: blank });
  assert.deepEqual([several.shown("modellib-together"), several.text("modellib-together"), several.shown("modellib-one-piece")], [true, "Put it together", false]);
  const one = await sheet({ [`/api/pieces/${id}`]: { ...blank, pieces: [pieces[0]] } });
  assert.deepEqual([one.shown("modellib-together"), one.shown("modellib-one-piece")], [false, false]);
  const many = await sheet({ [`/api/pieces/${id}`]: { ...blank, pieces: [pieces[0]], tooMany: 73 } });
  assert.deepEqual([many.shown("modellib-together"), many.text("modellib-one-piece")], [false, tooManyWords(73)]);
  const odd = await sheet({ [`/api/pieces/${id}`]: () => replied(422, { error: "That model has too much fine detail for the hub to take apart" }) });
  assert.deepEqual([odd.shown("modellib-together"), odd.text("modellib-one-piece")], [false, "That model has too much fine detail for the hub to take apart."]);
  const shut = await sheet({ [`/api/pieces/${id}`]: () => replied(423, { error: "The hub's locked down" }) });
  assert.deepEqual([shut.shown("modellib-together"), shut.shown("modellib-one-piece")], [false, false], "anything else that's wrong isn't about this model");
});

test("opened again while Claude's still writing, the sheet waits for him and shows the steps when they come", async () => {
  const working = { ...blank, claude: { ...claude, working: true } };
  /** @type {any} */
  let state = working;
  let reads = 0;
  /** @type {string[]} */
  const shows = [];
  const page = await sheet({ [`/api/pieces/${id}`]: () => ((reads += 1), state) }, { shows });
  await page.openSheet();
  assert.deepEqual([page.text("pieces-status"), page.byId("pieces-ask").disabled, page.shown("pieces-made"), page.shown("pieces-off")], [askingWords, true, false, false]);
  await page.pass(lookAgainMs * 2 + 100);
  assert.deepEqual([page.text("pieces-status"), page.byId("pieces-ask").disabled], [askingWords, true]);
  state = replied(500, { error: "The hub's restarting" });
  await page.pass(lookAgainMs);
  assert.equal(page.text("pieces-status"), "The hub's restarting.");
  state = written;
  await page.pass(lookAgainMs);
  assert.deepEqual([page.text("pieces-status"), page.byId("pieces-ask").disabled, page.shown("pieces-made"), shows], ["", false, true, [`${id} 1 slide`]]);
  const settled = reads;
  await page.pass(lookAgainMs * 5);
  assert.equal(reads, settled, "then it stops asking");
  state = working;
  await page.openSheet();
  page.byId("pieces-sheet").close();
  await page.pass(300, 50);
  const shut = reads;
  await page.pass(lookAgainMs * 5);
  assert.equal(reads, shut, "and it doesn't ask with the sheet shut");
  await page.openSheet();
  page.byId("pieces-makers").setAttribute("open", "");
  page.byId("pieces-sheet").close();
  await page.pass(300, 50);
  await page.openSheet();
  assert.deepEqual([page.byId("pieces-words").value, page.byId("pieces-makers").hasAttribute("open")], ["", false], "it opens afresh");
  const again = reads;
  await page.pass(lookAgainMs * 4);
  assert.ok(reads - again <= 4, `opened twice it still asks once a time, not ${reads - again}`);
});

test("if Claude can't do it while the sheet waits, he's told, Ask comes back, and what he's typing stays", async () => {
  /** @type {any} */
  let state = { ...written, claude: { ...claude, working: true } };
  /** @type {any[]} */
  const sent = [];
  const page = await sheet({ [`/api/pieces/${id}`]: () => state, [`PUT /api/pieces/${id}/steps`]: (/** @type {any} */ ask) => (sent.push(ask.body), replied(200, state)) });
  await page.openSheet();
  page.byId("pieces-steps").querySelectorAll(".pieces-change")[1].click();
  await page.settle();
  const [say] = page.byId("pieces-steps").querySelectorAll("textarea");
  say.value = "Half a sentence";
  page.byId("pieces-steps").querySelectorAll(".pieces-form button")[0].click();
  await page.settle();
  assert.deepEqual([sent, page.text("pieces-status")], [[], stillWritingWords], "his change would be written over, so it isn't taken yet");
  state = { ...written, claude: { ...claude, failed: "Claude couldn't be reached. Try again shortly" } };
  await page.pass(lookAgainMs + 100);
  assert.deepEqual([page.text("pieces-status"), page.byId("pieces-ask").disabled], ["Claude couldn't be reached. Try again shortly.", false]);
  assert.equal(page.byId("pieces-steps").querySelectorAll("textarea")[0], say);
  assert.equal(say.value, "Half a sentence");
});

test("the maker's words he'd pasted are still there when the sheet's opened again, in sight, until Claude's written the steps from them", async () => {
  const page = await sheet({ [`/api/pieces/${id}`]: blank });
  await page.openSheet();
  page.byId("pieces-words").value = "Push the lid on first";
  page.byId("pieces-sheet").close();
  await page.pass(300, 50);
  await page.openSheet();
  assert.deepEqual([page.byId("pieces-words").value, page.byId("pieces-makers").hasAttribute("open")], ["Push the lid on first", true]);
  await page.click("pieces-ask");
  await page.settle();
  page.byId("pieces-sheet").close();
  await page.pass(300, 50);
  await page.openSheet();
  assert.deepEqual([page.byId("pieces-words").value, page.byId("pieces-makers").hasAttribute("open")], ["", false]);
  const lost = await sheet({ [`/api/pieces/${id}`]: blank }, { writes: async () => ({ ok: false, says: "Claude couldn't be reached" }) });
  await lost.openSheet();
  lost.byId("pieces-words").value = "Push the lid on first";
  await lost.click("pieces-ask");
  await lost.settle();
  lost.byId("pieces-sheet").close();
  await lost.pass(300, 50);
  await lost.openSheet();
  assert.equal(lost.byId("pieces-words").value, "Push the lid on first", "it never got to him, so it's still his to send");
});

test("a step half written isn't lost by shutting the sheet, changing another step or moving it, and Cancel is what throws it away", async () => {
  /** @type {any} */
  let state = structuredClone(written);
  const page = await sheet({ [`/api/pieces/${id}`]: () => state, [`PUT /api/pieces/${id}/steps`]: (/** @type {any} */ ask) => (state = { ...state, steps: ask.body.steps.map((/** @type {any} */ step) => ({ ...step, how: "" })) }) });
  const boxes = () => page.byId("pieces-steps").querySelectorAll("textarea");
  const change = async (/** @type {number} */ index) => page.click(page.byId("pieces-steps").querySelectorAll(".pieces-change")[index]);
  const press = async (/** @type {string} */ words) => page.click(page.byId("pieces-steps").querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === words));
  await page.openSheet();
  await change(0);
  boxes()[0].value = "Stand the box up on its end.";
  page.byId("pieces-sheet").close();
  await page.pass(300, 50);
  await page.openSheet();
  await change(0);
  assert.deepEqual([boxes()[0].value, page.text("pieces-status")], ["Stand the box up on its end.", halfTypedWords]);
  boxes()[0].value = "Stand the box on its side.";
  await change(0);
  assert.deepEqual([boxes()[0].value, page.text("pieces-status")], ["Put the lid on.", otherStepWords]);
  await change(0);
  assert.equal(boxes()[0].value, "Stand the box on its side.");
  boxes()[0].value = "Stand the box up on its end.";
  await change(0);
  await change(0);
  assert.equal(boxes()[0].value, "Stand the box up on its end.");
  await press("Move it later");
  assert.deepEqual([state.steps[1].say, page.text("pieces-status")], ["Stand the box on the desk.", movedWords]);
  await change(0);
  await press("Move it later");
  assert.equal(page.text("pieces-status"), "Saved.", "nothing was typed in that one");
  assert.deepEqual(page.byId("pieces-steps").children.map((/** @type {any} */ one) => one.classList.contains("pieces-picked")).slice(0, 2), [false, true], "the one that moved is the one picked");
  await change(1);
  await press("Move it earlier");
  await change(1);
  assert.equal(boxes()[0].value, "Stand the box up on its end.");
  const good = page.replies[`PUT /api/pieces/${id}/steps`];
  page.replies[`PUT /api/pieces/${id}/steps`] = () => replied(500, { error: "no room" });
  await press("Move it earlier");
  assert.notEqual(page.text("pieces-status"), movedWords, "it didn't move");
  page.replies[`PUT /api/pieces/${id}/steps`] = good;
  await press("Save this step");
  assert.equal(state.steps[1].say, "Stand the box up on its end.");
  await change(1);
  boxes()[0].value = "Stand the box on the desk.";
  await press("Save this step");
  await change(1);
  assert.deepEqual([boxes()[0].value, page.text("pieces-status") === halfTypedWords], ["Stand the box on the desk.", false], "put back as it was, what was saved in between isn't half typed");
  boxes()[0].value = "Stand the box up on its end.";
  await press("Save this step");
  await change(1);
  assert.equal(boxes()[0].value, "Stand the box up on its end.");
  assert.notEqual(page.text("pieces-status"), halfTypedWords, "what's been saved isn't half typed");
  const choices = () => page.byId("pieces-steps").querySelectorAll("select");
  const ticks = () => page.byId("pieces-steps").querySelectorAll('input[type="checkbox"]');
  const picked = choices().map((/** @type {any} */ one) => one.querySelectorAll("option").map((/** @type {any} */ choice) => choice.value).find((/** @type {string} */ value) => value !== one.value && value !== "start"));
  for (const [at, one] of choices().entries()) one.value = picked[at];
  ticks()[1].checked = !ticks()[1].checked;
  const ticked = ticks().map((/** @type {any} */ one) => one.checked);
  page.byId("pieces-sheet").close();
  await page.pass(300, 50);
  await page.openSheet();
  await change(1);
  assert.deepEqual([choices().map((/** @type {any} */ one) => one.value), ticks().map((/** @type {any} */ one) => one.checked), page.text("pieces-status")], [picked, ticked, halfTypedWords], "its choices and ticks too");
  await press("Cancel");
  await change(1);
  boxes()[0].value = "Never mind";
  await press("Cancel");
  await change(1);
  assert.equal(boxes()[0].value, "Stand the box up on its end.");
  await change(0);
  assert.equal(page.text("pieces-status"), "", "nothing was typed in that one, so nothing's said to be left in it");
});

test("renaming a piece while a step's form is open keeps every word in the form, and both are saved", async () => {
  /** @type {any[]} */
  const sent = [];
  /** @type {any} */
  let state = written;
  const page = await sheet({ [`/api/pieces/${id}`]: () => state, [`PUT /api/pieces/${id}/steps`]: (/** @type {any} */ ask) => (sent.push(ask.body), (state = { ...written, pieces: pieces.map((one, index) => ({ ...one, name: ask.body.names[index].name })), steps: ask.body.steps.map((/** @type {any} */ one) => ({ ...one, how: `On top of the ${ask.body.names[0].name}.` })) }), replied(200, state)) });
  await page.openSheet();
  page.byId("pieces-steps").querySelectorAll(".pieces-change")[1].click();
  await page.settle();
  const form = page.byId("pieces-steps").querySelectorAll(".pieces-form")[0];
  form.querySelectorAll("textarea")[0].value = "Slide the lid on from the front.";
  const names = () => page.byId("pieces-list").querySelectorAll("input");
  const rename = async (/** @type {number} */ index, /** @type {string} */ words) => {
    names()[index].value = words;
    names()[index].dispatchEvent(pageEvent("change"));
    await page.settle();
  };
  await rename(0, "bottom half");
  await rename(2, "steel pin");
  assert.equal(page.byId("pieces-steps").querySelectorAll(".pieces-form")[0], form, "the very same form");
  assert.deepEqual([form.querySelectorAll("textarea")[0].value, form.querySelectorAll(".pieces-tick").map((/** @type {any} */ one) => one.textContent), form.querySelectorAll("select")[1].children[1].textContent], ["Slide the lid on from the front.", ["bottom half", "lid", "steel pin"], "bottom half"]);
  assert.deepEqual([page.byId("pieces-steps").querySelectorAll(".pieces-how")[0].textContent, page.text("pieces-left"), page.text("pieces-status")], ["On top of the bottom half.", "Not in any step yet: steel pin.", "Name saved."]);
  names()[1].value = "top half";
  names()[1].dispatchEvent(pageEvent("change"));
  form.querySelectorAll("button")[0].click();
  await page.settle();
  assert.deepEqual(sent.at(-1).names.map((/** @type {any} */ one) => one.name), ["bottom half", "top half", "steel pin"], "a tap on Save straight after a name keeps both");
  assert.equal(sent.at(-1).steps[1].say, "Slide the lid on from the front.");
});

test("asking Claude shows it's working, then the steps with a link to the bench, and asking again takes a second tap", async () => {
  let state = /** @type {any} */ (blank);
  let asks = 0;
  /** @type {((value: unknown) => void)[]} */
  const waiting = [];
  /** @type {string[]} */
  const shows = [];
  const page = await sheet({ [`/api/pieces/${id}`]: () => state }, { shows, writes: () => ((asks += 1), new Promise((done) => waiting.push(done))) });
  await page.openSheet();
  assert.deepEqual([page.shown("pieces-sheet"), page.text("pieces-model"), page.shown("pieces-made"), page.text("pieces-ask"), page.shown("pieces-by-hand"), page.text("pieces-off"), page.text("pieces-names")], [true, "Hinge box", false, askWords, true, noStepsWords, "box, lid, hinge pin"]);
  page.byId("pieces-ask").click();
  await page.settle();
  assert.deepEqual([page.text("pieces-status"), page.byId("pieces-ask").disabled, page.byId("pieces-by-hand").disabled, page.shown("pieces-off")], [askingWords, true, true, false]);
  page.byId("pieces-ask").click();
  state = { ...written, joined: true };
  waiting[0]({ ok: true });
  await page.pass(200, 10);
  assert.equal(asks, 1);
  assert.deepEqual([page.shown("pieces-made"), page.text("pieces-status"), page.byId("pieces-build").href.endsWith(`benchcam.html?from=app#model=${id}`), page.text("pieces-rough"), page.text("pieces-joined"), page.text("pieces-ask"), page.shown("pieces-off")], [true, "", true, roughWords, joinedWords, againWords, false]);
  assert.deepEqual(page.byId("pieces-steps").querySelectorAll(".pieces-say").map((/** @type {any} */ one) => one.textContent), steps.map((one) => one.say));
  assert.deepEqual(shows, [`${id} 1 slide`]);
  assert.equal(page.byId("pieces-steps").querySelectorAll(".pieces-see")[1].getAttribute("aria-label"), "Show step 2. Put the lid on. Done when: It lies flat.", "read out whole, not just its number");
  page.byId("pieces-steps").querySelectorAll(".pieces-see")[1].click();
  await page.settle();
  assert.deepEqual(shows, [`${id} 1 slide`, `${id} 2 slide`]);
  page.byId("pieces-ask").click();
  await page.settle();
  assert.deepEqual([asks, page.text("pieces-ask")], [1, replaceWords]);
  page.byId("pieces-ask").click();
  await page.settle();
  assert.equal(asks, 2);
  waiting[1]({ ok: false, says: "Claude couldn't be reached. Try again shortly." });
  await page.pass(200, 10);
  assert.deepEqual([page.text("pieces-status"), page.shown("pieces-made")], ["Claude couldn't be reached. Try again shortly.", true], "what he had is still there");
  page.byId("pieces-sheet").close();
  await page.settle();
  assert.equal(shows.at(-1), "gone", "the 3D goes when the sheet does");
});

test("he can put any step right: its words, pieces, place, way up and order, or take it out", async () => {
  /** @type {any[]} */
  const sent = [];
  let state = /** @type {any} */ (written);
  const page = await sheet({ [`/api/pieces/${id}`]: () => state, [`PUT /api/pieces/${id}/steps`]: (/** @type {any} */ ask) => (sent.push(ask.body), (state = { ...written, edited: true, steps: ask.body.steps.map((/** @type {any} */ one) => ({ ...one, how: "" })) }), replied(200, state)) });
  await page.openSheet();
  page.byId("pieces-steps").querySelectorAll(".pieces-change")[1].click();
  await page.settle();
  const form = page.byId("pieces-steps").querySelectorAll(".pieces-form")[0];
  const [say, done] = form.querySelectorAll("textarea");
  const [where, on, way, holds] = form.querySelectorAll("select");
  assert.deepEqual([say.value, done.value, where.value, on.value, way.value, holds.value], ["Put the lid on.", "It lies flat.", "above", "p1", "as-printed", "rest"]);
  say.value = "Slide the pin in.";
  form.querySelectorAll("input")[2].checked = true;
  where.value = "back";
  way.value = "on-its-side";
  holds.value = "slide";
  const buttons = () => page.byId("pieces-steps").querySelectorAll(".pieces-form button");
  buttons()[0].click();
  await page.settle();
  assert.deepEqual(sent[0].steps[1], { say: "Slide the pin in.", done: "It lies flat.", pieces: ["p2", "p3"], on: "p1", where: "back", way: "on-its-side", holds: "slide" });
  assert.deepEqual([sent[0].names, page.text("pieces-status")], [pieces.map((one) => ({ piece: one.id, name: one.name })), "Saved."]);
  await page.pass(saidForMs);
  assert.equal(page.text("pieces-status"), "", "good news goes by itself, so it never sits over the steps");
  page.byId("pieces-steps").querySelectorAll(".pieces-change")[1].click();
  await page.settle();
  const named = (/** @type {string} */ words) => buttons().find((/** @type {any} */ one) => one.textContent === words);
  named("Move it earlier").click();
  await page.settle();
  assert.equal(sent[1].steps[0].say, "Slide the pin in.");
  page.byId("pieces-steps").querySelectorAll(".pieces-change")[0].click();
  await page.settle();
  named("Take this step out").click();
  await page.settle();
  assert.equal(sent[2].steps.length, 1);
  const name = page.byId("pieces-list").querySelectorAll("input")[0];
  name.value = "bottom half";
  name.dispatchEvent(pageEvent("change"));
  await page.settle();
  assert.deepEqual(sent[3].names[0], { piece: "p1", name: "bottom half" });
});

test("with the switch off, or today's pictures used up, he's told, and can still write the steps himself", async () => {
  /** @type {any[]} */
  const sent = [];
  const off = { ...blank, claude: { ...claude, on: false } };
  const page = await sheet({ [`/api/pieces/${id}`]: off, [`PUT /api/pieces/${id}/steps`]: (/** @type {any} */ ask) => (sent.push(ask.body), replied(200, { ...off, by: "hand", steps: ask.body.steps.map((/** @type {any} */ one) => ({ ...one, how: "" })) })) });
  await page.openSheet();
  assert.deepEqual([page.text("pieces-off"), page.shown("pieces-ask"), page.shown("pieces-makers")], [offWords, false, false]);
  page.byId("pieces-by-hand").click();
  await page.settle();
  assert.deepEqual(sent[0].steps, [{ say: "Start with the box.", done: "It sits flat and steady.", pieces: ["p1"], on: null, where: "start", way: "as-printed", holds: "rest" }]);
  assert.equal(page.byId("pieces-steps").querySelectorAll(".pieces-form").length, 1, "and it's open to change");
  const full = await sheet({ [`/api/pieces/${id}`]: { ...blank, claude: { ...claude, today: 60 } } });
  await full.openSheet();
  assert.deepEqual([full.text("pieces-off"), full.byId("pieces-ask").disabled], [usedUpWords, true]);
});

test("the steps go up on the wall's workbench through the one walk-through, and he's told in the hub's own words if it doesn't show them", async () => {
  /** @type {any[]} */
  const sent = [];
  let opens = replied(201, { open: { guide: `model-${id}` }, say: "x" });
  let wall = replied(200, { shown: true, wall: "opened", say: "It's on the wall." });
  const note = (/** @type {any} */ ask) => void sent.push([ask.path, ask.body]);
  const page = await sheet({ [`/api/pieces/${id}`]: written, "POST /api/guides/open": (/** @type {any} */ ask) => (note(ask), opens), "POST /api/bench/show": (/** @type {any} */ ask) => (note(ask), wall) });
  await page.openSheet();
  const tap = async () => {
    page.byId("pieces-wall").click();
    await page.settle();
    return page.text("pieces-status");
  };
  assert.equal(await tap(), onWallWords);
  assert.deepEqual(sent, [["/api/guides/open", { model: id }], ["/api/bench/show", { what: "walk", id: `model-${id}` }]]);
  wall = replied(200, { shown: true, wall: "binned", say: "It's ready, but you've put the workbench page away." });
  assert.equal(await tap(), "It's ready, but you've put the workbench page away.");
  await page.pass(saidForMs * 2);
  assert.equal(page.text("pieces-status"), "It's ready, but you've put the workbench page away.", "what went wrong stays until he does something else");
  wall = replied(500, { error: "It broke" });
  assert.equal(await tap(), "The steps are open, but the wall didn't show them. It broke.");
  opens = replied(409, { error: "Guest mode is on, so only the phone starts a walk-through" });
  const before = sent.length;
  assert.equal(await tap(), "Couldn't put it on the wall. Guest mode is on, so only the phone starts a walk-through.");
  assert.equal(sent.length, before + 1, "and the wall isn't asked");
});

test("a save the hub refuses is said over the form, with every word he typed still in it, and so is a step it won't take out", async () => {
  const one = { ...written, steps: [steps[0]] };
  const page = await sheet({ [`/api/pieces/${id}`]: one, [`PUT /api/pieces/${id}/steps`]: replied(500, { error: "The disk is full" }), [`DELETE /api/pieces/${id}/steps`]: replied(500, { error: "The disk is full" }) });
  await page.openSheet();
  page.byId("pieces-steps").querySelectorAll(".pieces-change")[0].click();
  await page.settle();
  const [say] = page.byId("pieces-steps").querySelectorAll("textarea");
  say.value = "My own words.";
  const named = (/** @type {string} */ words) => page.byId("pieces-steps").querySelectorAll(".pieces-form button").find((/** @type {any} */ button) => button.textContent === words);
  named("Save this step").click();
  await page.settle();
  assert.deepEqual([page.text("pieces-status"), page.byId("pieces-steps").querySelectorAll("textarea")[0], say.value], ["Couldn't save that. The disk is full.", say, "My own words."]);
  named("Take this step out").click();
  await page.settle();
  assert.deepEqual([page.text("pieces-status"), page.byId("pieces-steps").querySelectorAll("textarea")[0]], ["Couldn't take that out. The disk is full.", say]);
  assert.match(readFileSync(new URL("./style.css", import.meta.url), "utf8"), /\.pieces-status \{\n  position: sticky;\n  bottom: 0;/, "it's kept in sight however long the steps are");
});

test("the drawing uses the sheet's one canvas and the model's own colour, says when it can't be had, and a slow one never lands on top of the next", async () => {
  /** @type {any[]} */
  const asked = [];
  /** @type {((shower: unknown) => void)[]} */
  const waiting = [];
  /** @type {string[]} */
  const shows = [];
  const page = await sheet({ "/api/model-library": { guest: false, models: [{ ...model, colour: "#c8102e" }], room: { bytes: 2048, mostBytes: 4e9, models: 1, mostModels: 500, full: false } }, [`/api/pieces/${id}`]: written, [`PUT /api/pieces/${id}/steps`]: replied(200, written) }, { shows, opens: (canvas, given, options) => (asked.push([canvas.id, given, options]), new Promise((done) => waiting.push(done))) });
  await page.openSheet();
  assert.deepEqual([asked, page.shown("pieces-canvas"), page.text("pieces-note")], [[["pieces-canvas", id, { colour: "#c8102e" }]], true, gettingWords]);
  page.byId("pieces-steps").querySelectorAll(".pieces-change")[1].click();
  await page.settle();
  page.byId("pieces-steps").querySelectorAll(".pieces-form button")[0].click();
  await page.pass(10);
  assert.equal(asked.length, 2, "the steps changed, so it's drawn again");
  waiting[0]({ show: () => void shows.push("old"), close: () => void shows.push("old gone") });
  await page.settle();
  assert.deepEqual(shows, ["old gone"]);
  waiting[1](page.viewer);
  await page.settle();
  assert.deepEqual([shows, page.shown("pieces-note"), page.text("pieces-rough")], [["old gone", `${id} 2 slide`], false, roughWords]);
  const without = await sheet({ [`/api/pieces/${id}`]: written }, { opens: async () => ({ failed: "not read", says: "The hub couldn't draw this model." }) });
  await without.openSheet();
  assert.deepEqual([without.shown("pieces-canvas"), without.text("pieces-note"), without.shown("pieces-rough"), without.byId("pieces-steps").children.length], [false, "The hub couldn't draw this model.", false, 2], "the words are all still there");
  const away = await sheet({ [`/api/pieces/${id}`]: written }, { opens: () => Promise.reject(new Error("offline")) });
  await away.openSheet();
  assert.equal(away.text("pieces-note"), notLoadedWords);
});

test("with movement off the piece doesn't slide", async () => {
  /** @type {string[]} */
  const shows = [];
  const page = await sheet({ [`/api/pieces/${id}`]: written }, { shows, motion: "reduced" });
  await page.openSheet();
  assert.deepEqual(shows, [`${id} 1 still`]);
});

test("the sheet shuts, and its drawing goes, the moment guests are here", async () => {
  /** @type {string[]} */
  const shows = [];
  let mode = "normal";
  const page = await sheet({ "/api/mode": () => ({ ...pageReplies()["/api/mode"], mode }), [`/api/pieces/${id}`]: written }, { shows });
  await page.openSheet();
  assert.equal(page.shown("pieces-sheet"), true);
  mode = "guest";
  await page.pass(11_000);
  assert.deepEqual([page.shown("pieces-sheet"), shows.at(-1)], [false, "gone"]);
});

test("a step of Claude's that was too long is named on the sheet, with what to do about it", async () => {
  const long = await sheet({ [`/api/pieces/${id}`]: { ...written, steps: [{ ...steps[0], say: "Stand the box\u2026" }, steps[1]] } });
  await long.openSheet();
  assert.equal(long.text("pieces-who"), `${writtenWords} Step 1 was too long to keep whole, so it stops at the three dots. Tap Change to finish it.`);
});

test("everything from a model's file or from Claude goes in as plain text", async () => {
  const nasty = { ...written, title: hostile, pieces: [{ ...pieces[0], name: hostile }, ...pieces.slice(1)], steps: [{ ...steps[0], say: hostile, done: hostile, how: hostile }], left: ["p1"] };
  const page = await sheet({ [`/api/pieces/${id}`]: nasty });
  await page.openSheet();
  assert.equal(page.byId("pieces-sheet").querySelectorAll("img").length, 0);
  assert.ok(page.text("pieces-steps").includes(hostile));
  assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|outerHTML/);
});

test("with Claude busy on one model, the next one's buttons come back when he's done", async () => {
  const other = "0000000b";
  /** @type {((value: unknown) => void)[]} */
  const waiting = [];
  const page = await sheet({ [`/api/pieces/${id}`]: blank, [`/api/pieces/${other}`]: { ...blank, id: other, title: "Lamp" }, "/api/model-library": { guest: false, models: [model, { ...model, id: other, title: "Lamp" }], room: { bytes: 2048, mostBytes: 4e9, models: 2, mostModels: 500, full: false } } }, { writes: () => new Promise((done) => waiting.push(done)) });
  await page.openSheet();
  await page.click("pieces-ask");
  page.byId("pieces-sheet").close();
  await page.pass(300, 50);
  page.byId("modellib-rows").querySelectorAll("li")[1].querySelector("button").click();
  await page.settle();
  await page.openSheet();
  assert.deepEqual([page.text("pieces-model"), page.byId("pieces-ask").disabled], ["Lamp", true]);
  waiting[0]({ ok: true });
  await page.pass(200, 10);
  assert.deepEqual([page.text("pieces-model"), page.byId("pieces-ask").disabled, page.byId("pieces-by-hand").disabled], ["Lamp", false, false]);
});

test("steps Claude wrote that can't be read back at once aren't passed over: the old ones go, and the new ones come when the hub's back", async () => {
  /** @type {any} */
  let state = written;
  const newer = { ...written, steps: [{ ...steps[0], say: "Lay the box on its back." }, steps[1]] };
  const page = await sheet({ [`/api/pieces/${id}`]: () => state }, { writes: async () => ((state = replied(500, { error: "The hub's restarting" })), { ok: true }) });
  await page.openSheet();
  await page.click("pieces-ask");
  await page.click("pieces-ask");
  assert.deepEqual([page.text("pieces-status"), page.shown("pieces-made"), page.shown("pieces-fold")], ["The hub's restarting.", false, false]);
  state = newer;
  await page.pass(lookAgainMs + 100);
  assert.deepEqual([page.text("pieces-status"), page.shown("pieces-made"), page.byId("pieces-ask").disabled, page.byId("pieces-steps").querySelector(".pieces-say").textContent], ["", true, false, "Lay the box on its back."]);
});

test("when Claude couldn't write them and the hub can't be read either, he's told why and Ask comes back", async () => {
  /** @type {any} */
  let state = blank;
  const page = await sheet({ [`/api/pieces/${id}`]: () => state }, { writes: async () => ((state = replied(500, { error: "The hub's restarting" })), { ok: false, says: "Claude couldn't be reached. Try again shortly." }) });
  await page.openSheet();
  await page.click("pieces-ask");
  assert.deepEqual([page.text("pieces-status"), page.byId("pieces-ask").disabled, page.byId("pieces-by-hand").disabled], ["Claude couldn't be reached. Try again shortly.", false, false]);
});
