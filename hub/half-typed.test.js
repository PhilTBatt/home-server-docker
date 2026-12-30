// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { closeWords, notOpenedWords, saveFirstWords, sureCloseWords } from "./design-sheet.js";
import { createHalfTyped, halfTypedWords, openAgainWords, saveWaitMs, stillTypingWords } from "./half-typed.js";
import { pageEvent } from "./page-dom.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied, silent } from "./page-rig.js";

/**
 * @param {string} id
 * @param {string} value
 * @param {string} [type]
 * @returns {any}
 */
const box = (id, value, type = "text") => ({ id, value, type, tagName: "INPUT", dataset: {}, checked: false });

test("what's typed is kept by the thing it's for, only while it differs from what's saved, and never put over what's newer", () => {
  const [name, place] = [box("name", "LED"), box("place", "A1")];
  const typed = createHalfTyped(() => [name, place]);
  assert.equal(typed.opened("one"), false);
  assert.equal(typed.changed(), false);
  place.value = "B2";
  assert.equal(typed.changed(), true);
  typed.shut();
  [name.value, place.value] = ["Servo", "C3"];
  assert.equal(typed.opened("two"), false, "another thing opens as it is");
  typed.shut();
  [name.value, place.value] = ["LED, red", "A1"];
  assert.equal(typed.opened("one"), true);
  assert.deepEqual([name.value, place.value], ["LED, red", "B2"], "only what he typed goes back in");
  typed.shut();
  [name.value, place.value] = ["LED, red", "B2"];
  assert.equal(typed.opened("one"), false, "it's what's saved now, so nothing's half typed");
});

test("a save counts only what it sent, whether the sheet's still up, shut or opened again since", () => {
  const notes = box("notes", "");
  const typed = createHalfTyped(() => [notes]);
  typed.opened("one");
  notes.value = "sent";
  let sent = typed.sending();
  notes.value = "sent, and more";
  typed.saved(sent);
  assert.deepEqual([typed.still(sent), typed.changed()], [true, true]);
  typed.shut();
  notes.value = "sent";
  assert.equal(typed.opened("one"), true);
  assert.equal(notes.value, "sent, and more");
  sent = typed.sending();
  typed.shut();
  typed.saved(sent);
  assert.equal(typed.still(sent), false);
  notes.value = "sent, and more";
  assert.equal(typed.opened("one"), false);
  typed.shut();
  notes.value = "";
  typed.opened("one");
  assert.deepEqual([typed.still(sent), typed.reopened(sent)], [false, true], "the same thing opened again isn't the same sheet, unless it's got just what was sent in it");
  notes.value = "sent, and more";
  assert.equal(typed.still(sent), true);
  typed.saved(sent);
  assert.equal(typed.changed(), false, "so nothing in it is unsaved");
  notes.value = "more again";
  assert.deepEqual([typed.still(sent), typed.changed()], [false, true]);
  notes.value = "going";
  typed.forget("one");
  typed.shut();
  notes.value = "";
  assert.equal(typed.opened("one"), false);
});

test("a tick is kept like any words, and a choice that isn't on the list yet waits for it", () => {
  const tick = { ...box("", "warped", "checkbox"), checked: false };
  const pick = { ...box("model", "", "select-one"), tagName: "SELECT", options: [{ value: "" }] };
  const typed = createHalfTyped(() => [tick, pick]);
  typed.opened("one");
  tick.checked = true;
  pick.options = [{ value: "" }, { value: "library:1" }];
  pick.value = "library:1";
  typed.shut();
  tick.checked = false;
  Object.assign(pick, { options: [{ value: "" }], value: "" });
  assert.equal(typed.opened("one"), true);
  assert.deepEqual([tick.checked, pick.value], [true, ""]);
  typed.shut();
  tick.checked = false;
  assert.equal(typed.opened("one"), true);
  pick.options = [{ value: "" }, { value: "library:1" }];
  typed.put("model");
  assert.equal(pick.value, "library:1", "shut before the list came, it still wasn't lost");
});

test("words saved after the sheet's shut leave what was typed after them, words taken back or thrown away aren't kept, and a list that never came for one thing says nothing of another", () => {
  const notes = box("notes", "");
  const typed = createHalfTyped(() => [notes]);
  const open = (/** @type {string} */ id, /** @type {string} */ saved) => {
    notes.value = saved;
    return [typed.opened(id), notes.value];
  };
  open("one", "");
  notes.value = "sent";
  const sent = typed.sending();
  notes.value = "sent, and more";
  typed.shut();
  typed.saved(sent);
  assert.deepEqual(open("one", ""), [true, "sent, and more"]);
  notes.value = "";
  typed.shut();
  assert.deepEqual(open("one", ""), [false, ""], "he put it back as it was");
  notes.value = "thrown away";
  typed.shut();
  typed.forget("one");
  assert.deepEqual(open("one", ""), [false, ""]);
  const pick = { ...box("model", "", "select-one"), tagName: "SELECT", options: [{ value: "" }, { value: "library:1" }] };
  const links = createHalfTyped(() => [pick]);
  links.opened("one");
  pick.value = "library:1";
  links.shut();
  Object.assign(pick, { options: [{ value: "" }], value: "" });
  links.opened("one");
  links.shut();
  pick.value = "";
  links.opened("two");
  links.shut();
  Object.assign(pick, { options: [{ value: "" }, { value: "library:2" }], value: "library:2" });
  assert.deepEqual([links.opened("two"), pick.value], [false, "library:2"], "nothing was typed for the second one");
});

/** @type {[string, string, (page: any) => any, string, string, string][]} */
const sheets = [
  ["a new part", "parts", (page) => page.byId("parts-new"), "parts-sheet", "parts-name", "parts-form-status"],
  ["a part", "parts", (page) => page.byId("parts-list").querySelectorAll("button").at(-1), "parts-sheet", "parts-place", "parts-form-status"],
  ["a new spool", "workshop/filament", (page) => page.byId("filament-add"), "filament-sheet", "filament-colour-name", "filament-sheet-status"],
  ["a spool", "workshop/filament", (page) => page.byId("filament-rows").querySelector("button"), "filament-sheet", "filament-shop", "filament-sheet-status"],
  ["a log entry", "workshop/log", (page) => page.byId("worklog-rows").querySelector("button"), "worklog-sheet", "worklog-notes", "worklog-sheet-status"],
  ["something to log", "workshop/log", (page) => page.byId("notebook-new"), "notebook-sheet", "notebook-notes", "notebook-form-status"],
  ["a project", "projects", (page) => page.byId("making-list").children[0], "making-sheet", "making-notes", "making-sheet-status"],
  ["a new project", "projects", (page) => page.byId("making-new"), "addto-sheet", "addto-name", "addto-status"],
  ["a card", "projects/cards", (page) => page.byId("deckbuilder-cards").querySelector(".deckbuilder-edit-button"), "deckbuilder-edit", "deckbuilder-edit-name", "deckbuilder-edit-status"],
  ["a design to ask for", "workshop/models", (page) => page.byId("modellib-design"), "design-sheet", "design-text", "design-status"],
];

test("every sheet he types in on Projects, Parts and Workshop still has it after Back, and says it isn't saved; one he hasn't typed in says nothing", async () => {
  for (const [name, where, from, sheet, field, status] of sheets) {
    const page = await openPage({ features: { ...featuresOf("all"), modelDesign: true }, replies: { ...pageReplies(), "/api/design": { guest: false, running: true, jarvis: true, today: 0, most: 20, work: null, failed: null, design: null } } });
    await page.open(where);
    await page.click(from(page));
    assert.equal(page.byId(sheet).open, true, name);
    assert.equal(page.text(status), "", `${name}: nothing's typed yet`);
    page.byId(field).value = "Half typed";
    await page.back();
    assert.equal(page.byId(sheet).open, false, name);
    await page.click(from(page));
    assert.deepEqual([page.byId(field).value, page.text(status)], ["Half typed", halfTypedWords], name);
  }
});

test("guests coming shut the sheet he's typing in, and what he'd typed is back once they've gone", async () => {
  /** @type {any} */
  let mode = { ...pageReplies()["/api/mode"], mode: "normal" };
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/mode": () => mode } });
  await page.open("workshop/filament");
  await page.click("filament-add");
  page.byId("filament-colour-name").value = "Half typed";
  mode = { ...mode, mode: "guest" };
  await page.pass(11_000);
  assert.equal(page.byId("filament-sheet").open, false);
  mode = { ...mode, mode: "normal" };
  await page.pass(11_000);
  await page.click("filament-add");
  assert.deepEqual([page.byId("filament-colour-name").value, page.text("filament-sheet-status")], ["Half typed", halfTypedWords]);
});

/**
 * @returns {{ reply: () => Promise<Response>, answer: (response: Response) => void }}
 */
function slow() {
  /** @type {(response: Response) => void} */
  let answer = () => {};
  const waiting = new Promise((/** @type {(response: Response) => void} */ done) => (answer = done));
  return { reply: () => waiting, answer: (response) => answer(response) };
}

test("a slow save that lands after he's opened another one shuts nothing and takes nothing he's typed", async () => {
  const { spools } = pageReplies()["/api/filament"];
  const spool = slow();
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), [`PUT /api/filament/spools/${spools[0].id}`]: spool.reply } });
  await page.open("workshop/filament");
  const rows = () => page.byId("filament-rows").querySelectorAll("button");
  await page.click(rows()[0]);
  page.byId("filament-shop").value = "Corner shop";
  page.byId("filament-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  await page.back();
  await page.click(rows()[1]);
  page.byId("filament-shop").value = "Half typed";
  spool.answer(replied(200, { spool: spools[0] }));
  await page.settle();
  assert.deepEqual([page.byId("filament-sheet").open, page.byId("filament-shop").value, page.text("filament-status")], [true, "Half typed", "Saved."]);
  await page.back();
  await page.click(rows()[0]);
  assert.equal(page.text("filament-sheet-status"), "", "what was saved isn't half typed");

  const part = slow();
  const { parts } = pageReplies()["/api/parts"];
  const drawer = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), [`PATCH /api/parts/${parts[0].id}`]: part.reply } });
  await drawer.open("parts");
  await drawer.click(drawer.byId("parts-list").querySelectorAll("button")[2]);
  drawer.byId("parts-place").value = "D4";
  drawer.byId("parts-form").dispatchEvent(pageEvent("submit"));
  await drawer.settle();
  await drawer.back();
  await drawer.click("parts-new");
  drawer.byId("parts-name").value = "Half typed";
  part.answer(replied(200, { part: parts[0], view: pageReplies()["/api/parts"] }));
  await drawer.settle();
  assert.deepEqual([drawer.byId("parts-sheet").open, drawer.byId("parts-name").value, drawer.text("parts-status")], [true, "Half typed", "Saved."]);

  const entry = slow();
  const { rows: logged } = pageReplies()["/api/workshop-log/all"];
  const first = logged[0];
  const log = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), [first.book === "log" ? `PUT /api/workshop-log/${first.entry.id}` : `PUT /api/workshop-log/notebook/${first.entry.id}`]: entry.reply } });
  await log.open("workshop/log");
  await log.click(log.byId("worklog-rows").querySelectorAll("button")[0]);
  log.byId("worklog-notes").value = "First one's notes";
  log.byId("worklog-form").dispatchEvent(pageEvent("submit"));
  await log.settle();
  await log.back();
  await log.click(log.byId("worklog-rows").querySelectorAll("button")[1]);
  log.byId("worklog-notes").value = "Half typed";
  entry.answer(replied(200, {}));
  await log.settle();
  assert.deepEqual([log.byId("worklog-sheet").open, log.byId("worklog-notes").value, log.text("worklog-status")], [true, "Half typed", "Saved."]);
});

/** @type {{ name: string, where: string, open: (page: any) => any, other: (page: any) => any, sheet: string, field: string, otherField?: string, send: (page: any) => any, route: string, good: () => Response, card: string }[]} */
const saves = [
  { name: "a card", where: "projects/cards", open: (page) => page.byId("deckbuilder-cards").querySelectorAll(".deckbuilder-edit-button")[0], other: (page) => page.byId("deckbuilder-cards").querySelectorAll(".deckbuilder-edit-button")[1], sheet: "deckbuilder-edit", field: "deckbuilder-edit-name", send: (page) => page.click("deckbuilder-edit-save"), route: "POST /api/deckbuilder/cards", good: () => replied(200, { card: {} }), card: "deckbuilder-status" },
  { name: "a spool", where: "workshop/filament", open: (page) => page.byId("filament-rows").querySelectorAll("button")[0], other: (page) => page.byId("filament-rows").querySelectorAll("button")[1], sheet: "filament-sheet", field: "filament-shop", send: (page) => page.byId("filament-form").dispatchEvent(pageEvent("submit")), route: "PUT /api/filament/spools", good: () => replied(200, {}), card: "filament-status" },
  { name: "a new spool", where: "workshop/filament", open: (page) => page.byId("filament-add"), other: (page) => page.byId("filament-rows").querySelectorAll("button")[1], sheet: "filament-sheet", field: "filament-colour-name", send: (page) => page.byId("filament-form").dispatchEvent(pageEvent("submit")), route: "POST /api/filament/spools", good: () => replied(201, {}), card: "filament-status" },
  { name: "a part", where: "parts", open: (page) => page.byId("parts-list").querySelectorAll("button")[2], other: (page) => page.byId("parts-new"), sheet: "parts-sheet", field: "parts-place", send: (page) => page.byId("parts-form").dispatchEvent(pageEvent("submit")), route: "PATCH /api/parts", good: () => replied(200, { view: pageReplies()["/api/parts"] }), card: "parts-status" },
  { name: "a project", where: "projects", open: (page) => page.byId("making-list").children[0], other: (page) => page.byId("making-list").children[1], sheet: "making-sheet", field: "making-notes", send: (page) => page.byId("making-form").dispatchEvent(pageEvent("submit")), route: "PUT /api/projects/making", good: () => replied(200, { project: { ...pageReplies()["/api/projects/making"].projects[0], notes: "" } }), card: "making-status" },
  { name: "a new project", where: "projects", open: (page) => page.byId("making-new"), other: (page) => page.byId("making-list").children[1], sheet: "making-sheet", field: "addto-name", otherField: "making-notes", send: (page) => page.byId("addto-form").dispatchEvent(pageEvent("submit")), route: "POST /api/projects/making", good: () => replied(201, { project: { ...pageReplies()["/api/projects/making"].projects[0], id: "0a0b0c1f", name: "Half typed" } }), card: "making-status" },
  { name: "a log entry", where: "workshop/log", open: (page) => page.byId("worklog-rows").querySelectorAll("button")[0], other: (page) => page.byId("worklog-rows").querySelectorAll("button")[1], sheet: "worklog-sheet", field: "worklog-notes", send: (page) => page.byId("worklog-form").dispatchEvent(pageEvent("submit")), route: "PUT /api/workshop-log", good: () => replied(200, {}), card: "worklog-status" },
];

const statusOf = Object.fromEntries(sheets.map(([, , , , field, status]) => [field.split("-")[0], status]));

test("whichever sheet it is, a save the hub never answers is given up on, one refused after he's left is said on the card with his words kept, and one that lands late shuts nothing", async () => {
  for (const { name, where, open, other, sheet, field, otherField = field, send, route, good, card } of saves) {
    /** @type {((response: Response) => void)[]} */
    const answers = [];
    /** @type {any} */
    const replies = pageReplies();
    const known = replies["/api/projects/making"].projects;
    const paths = [...replies["/api/deckbuilder"].cards.map((/** @type {any} */ one) => `/${one.id}`), ...replies["/api/filament"].spools.map((/** @type {any} */ one) => `/${one.id}`), ...replies["/api/parts"].parts.map((/** @type {any} */ one) => `/${one.id}`), ...known.map((/** @type {any} */ one) => `/${one.id}`), ...replies["/api/workshop-log/all"].rows.map((/** @type {any} */ one) => (one.book === "log" ? `/${one.entry.id}` : `/notebook/${one.entry.id}`)), ""];
    const asked = (/** @type {any} */ _ask, /** @type {AbortSignal} */ signal) => new Promise((done, refuse) => {
      answers.push(done);
      signal?.addEventListener("abort", () => refuse(signal.reason));
    });
    for (const path of paths) replies[`${route}${path}`] = asked;
    const page = await openPage({ features: featuresOf("all"), replies });
    const status = sheets.find((one) => one[4] === field)?.[5] ?? /** @type {string} */ (statusOf[field.split("-")[0]]);
    await page.open(where);
    await page.click(open(page));
    page.byId(field).value = "Half typed";
    await send(page);
    await page.settle();
    assert.equal(answers.length, 1, name);
    await page.pass(saveWaitMs);
    assert.match(page.text(status), /the API couldn't be reached|Couldn't reach the API/, `${name}: given up on`);
    assert.equal(page.byId(field).value, "Half typed", name);
    await send(page);
    await page.settle();
    assert.equal(answers.length, 2, `${name}: it can be sent again`);
    await page.back();
    answers[1](replied(500, { error: "no room" }));
    await page.settle();
    assert.match(page.text(card), /no room/, `${name}: said on the card`);
    assert.ok(page.text(card).endsWith(openAgainWords), name);
    await page.click(open(page));
    assert.deepEqual([page.byId(field).value, page.text(status)], ["Half typed", halfTypedWords], name);
    await send(page);
    await page.settle();
    await page.back();
    await page.click(other(page));
    page.byId(otherField).value = "Another";
    answers[2](good());
    await page.pass(500);
    assert.deepEqual([page.byId(sheet).open, page.byId(otherField).value], [true, "Another"], `${name}: what's open is left alone`);
    if (otherField === field) assert.equal(page.text(status), "", `${name}: and nothing's said there of the other one`);
    await page.back();
    await page.click(open(page));
    assert.deepEqual([page.text(status), page.byId(field).value === "Half typed"], ["", false], `${name}: what's saved isn't half typed`);
  }
});

test("something new that's slow to save and has been opened again since is added once: the sheet shuts with it, and one he's changed says which of the two isn't saved", async () => {
  const newPart = { name: "a new part", where: "parts", open: (/** @type {any} */ page) => page.byId("parts-new"), field: "parts-name", send: (/** @type {any} */ page) => page.byId("parts-form").dispatchEvent(pageEvent("submit")), route: "POST /api/parts", good: () => replied(201, { view: pageReplies()["/api/parts"] }) };
  for (const { name, where, open, field, send, route, good } of [newPart, ...saves.filter((one) => ["a new spool", "a new project"].includes(one.name))]) {
    const [, , , sheet, , status] = sheets.find((one) => one[0] === name) ?? assert.fail(name);
    for (const changed of [false, true]) {
      const save = slow();
      const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), [route]: save.reply } });
      await page.open(where);
      await page.click(open(page));
      page.byId(field).value = "Half typed";
      await send(page);
      await page.settle();
      await page.back();
      await page.click(open(page));
      assert.deepEqual([page.byId(field).value, page.text(status)], ["Half typed", halfTypedWords], name);
      if (changed) page.byId(field).value = "Another";
      save.answer(good());
      await page.settle();
      assert.equal(page.byId(sheet).open, changed, name);
      if (changed) assert.deepEqual([page.byId(field).value, page.text(status)], ["Another", stillTypingWords], name);
      await page.pass(500);
      if (!changed && !page.byId("making-sheet").open) await page.click(open(page));
      if (!changed) assert.notEqual(page.byId(field).value, "Half typed", `${name}: nothing's left to add again`);
    }
  }
});

test("something logged that's slow to save doesn't wipe the next one he's started", async () => {
  const entry = slow();
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/notebook": entry.reply } });
  await page.open("workshop/log");
  await page.click("notebook-new");
  await page.click(page.byId("notebook-form").querySelector('input[name="notebook-kind"][value="board"]'));
  page.byId("notebook-brain").checked = false;
  page.byId("notebook-title").value = "Blink board";
  page.byId("notebook-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  await page.back();
  await page.click("notebook-new");
  page.byId("notebook-title").value = "Doorbell board";
  entry.answer(replied(201, { entry: { id: "0123456789ab" } }));
  await page.settle();
  assert.deepEqual([page.byId("notebook-sheet").open, page.byId("notebook-title").value, page.text("notebook-form-status"), page.text("worklog-status")], [true, "Doorbell board", stillTypingWords, "Saved."]);
});

test("a save that fails after the sheet's shut says so on the card, with the words kept, and one the hub never answers is given up on", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/parts": (/** @type {any} */ _ask, /** @type {AbortSignal} */ signal) => new Promise((_done, refuse) => signal.addEventListener("abort", () => refuse(signal.reason))) } });
  await page.open("parts");
  await page.click("parts-new");
  page.byId("parts-name").value = "LED red";
  page.byId("parts-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  await page.back();
  await page.pass(saveWaitMs);
  assert.equal(page.text("parts-status"), `Couldn't reach the API. ${openAgainWords}`);
  const first = page.asks.findLast((one) => one.method === "POST");
  page.replies["POST /api/parts"] = offline;
  await page.click("parts-new");
  assert.equal(page.byId("parts-name").value, "LED red");
  page.byId("parts-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  const again = page.asks.findLast((one) => one.method === "POST");
  assert.equal(again?.saveKey, first?.saveKey, "the same part sent again is the same part, so one the hub did keep isn't added twice");
});

test("a code looked up while he's typing a new part never opens over it", async () => {
  const found = slow();
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/parts/lookup": found.reply } });
  await page.open("parts");
  page.byId("parts-code").value = "5012345678900";
  page.byId("parts-find").dispatchEvent(pageEvent("submit"));
  await page.settle();
  await page.click("parts-new");
  page.byId("parts-name").value = "Half typed";
  found.answer(replied(200, { part: null }));
  await page.settle();
  assert.deepEqual([page.byId("parts-name").value, page.byId("parts-form-code").value, page.text("parts-form-status")], ["Half typed", "", "5012345678900 isn't in the drawer yet. Look it up again to add it."]);
});

test("each project's next step is kept half typed on its own page, said to be unsaved, and a slow save never writes over what he's typed since", async () => {
  const { projects } = pageReplies()["/api/projects"];
  const save = slow();
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), [`PUT /api/projects/${projects[0].owner}/${projects[0].name}/next`]: save.reply } });
  await page.open("projects/list");
  const card = (/** @type {number} */ index) => page.byId("projects-list").querySelectorAll("button")[index];
  await page.click(card(0));
  page.byId("project-next-text").value = "First half";
  await page.click("project-back");
  await page.pass(5);
  await page.click(card(1));
  assert.equal(page.text("project-next-status"), "");
  page.byId("project-next-text").value = "Second half";
  await page.click("project-back");
  await page.pass(5);
  await page.click(card(0));
  assert.deepEqual([page.byId("project-next-text").value, page.text("project-next-status")], ["First half", halfTypedWords]);
  page.byId("project-next-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  page.byId("project-next-text").value = "First half, and more";
  save.answer(replied(200, { next: { text: "First half", at: "2026-12-14T08:05:00.000Z" } }));
  await page.settle();
  assert.equal(page.byId("project-next-text").value, "First half, and more");
  await page.click("project-back");
  await page.pass(5);
  await page.click(card(1));
  assert.deepEqual([page.byId("project-next-text").value, page.text("project-next-status")], ["Second half", halfTypedWords]);
});

test("a design that isn't saved takes a second tap to close, and changing a model with Claude never throws it away", async () => {
  const design = { title: "Hall hook", request: "a hook", params: [], rev: 3, ready: true, rendering: false, error: null, saved: null, unsaved: true, triangles: 240, bytes: 12_084, file: "hall-hook.stl", remix: null, chips: [], share: true, shareWhy: null };
  /** @type {any} */
  let state = { guest: false, running: true, jarvis: true, today: 1, most: 20, work: null, failed: null, design };
  const closed = () => page.asks.filter((one) => one.method === "DELETE").length;
  const page = await openPage({ features: { ...featuresOf("all"), modelDesign: true }, replies: { ...pageReplies(), "/api/design": () => state, "DELETE /api/design": () => ((state = { ...state, design: null }), { closed: true }) } });
  await page.open("workshop/models");
  await page.click(page.byId("modellib-rows").querySelector("button"));
  await page.click("modellib-remix");
  await page.pass(300);
  assert.deepEqual([page.text("design-status"), page.text("design-name"), closed()], [saveFirstWords, "Hall hook", 0]);
  await page.click("design-close");
  assert.deepEqual([page.text("design-close"), closed()], [sureCloseWords, 0]);
  const { unsaved: _unsaid, ...older } = design;
  state = { ...state, design: { ...older, rev: 4 } };
  await page.back();
  await page.click("modellib-design");
  await page.click("design-close");
  assert.deepEqual([page.text("design-close"), closed()], [sureCloseWords, 0], "a hub that can't say whether it's saved, with it in none of his models");
  await page.click("design-close");
  assert.equal(closed(), 1);
  state = { ...state, design: { ...design, saved: "0000000a", unsaved: false } };
  await page.back();
  await page.click("modellib-design");
  assert.equal(page.text("design-close"), closeWords);
  await page.click("design-close");
  assert.equal(closed(), 2, "one that's in his models closes at once");
});

test("opening a model's design when the designer can't be read leaves whatever's open there alone, and says nothing was opened", async () => {
  const { models } = pageReplies()["/api/model-library"];
  for (const button of ["modellib-reopen", "modellib-remix"]) {
    const page = await openPage({ features: { ...featuresOf("all"), modelDesign: true }, replies: { ...pageReplies(), "/api/model-library": { ...pageReplies()["/api/model-library"], models: [{ ...models[0], origin: "designed" }] }, "/api/design": () => replied(500, { error: "the hub's busy" }) } });
    await page.open("workshop/models");
    await page.click(page.byId("modellib-rows").querySelector("button"));
    await page.click(button);
    await page.pass(300);
    assert.equal(page.text("design-status"), `Couldn't read the designer: the hub's busy. ${notOpenedWords}`, button);
    assert.deepEqual(page.asks.filter((one) => one.path.startsWith("/api/design") && one.method !== "GET"), [], button);
    page.replies["/api/design"] = { guest: false, running: true, jarvis: true, today: 0, most: 20, work: null, failed: null, design: null };
    await page.pass(6_000);
    assert.deepEqual([page.shown("design-form"), page.shown("design-from")], [true, false], `${button}: a new design isn't said to go with that model`);
  }
});
test("the designer looks again by itself after a miss, and takes the miss off once it's read", async () => {
  /** @type {any} */
  let reply = offline;
  const page = await openPage({ features: { ...featuresOf("all"), modelDesign: true }, replies: { ...pageReplies(), "/api/design": () => reply, "POST /api/design/ask": silent } });
  await page.open("workshop/models");
  await page.click("modellib-design");
  assert.equal(page.text("design-status"), "Couldn't read the designer: the API couldn't be reached.");
  reply = { guest: false, running: true, jarvis: true, today: 0, most: 20, work: null, failed: null, design: null };
  await page.pass(6000);
  assert.equal(page.text("design-status"), "");
});

test("a lockdown takes what the Workshop's cards were showing off the page and shuts their sheets, and it's back once that's undone", async () => {
  const locked = () => replied(423, { error: "The hub's locked down" });
  /** @type {[string, string, string, string, string][]} */
  const cards = [
    ["workshop/print", "/api/print-list", "printlist-rows", "printlist-status", ""],
    ["workshop/models", "/api/model-library", "modellib-rows", "modellib-status", "modellib-sheet"],
    ["workshop/models", "/api/models", "models-results", "models-status", "model-sheet"],
    ["workshop/filament", "/api/filament", "filament-rows", "filament-status", "filament-sheet"],
  ];
  for (const [where, route, rows, status, sheet] of cards) {
    const good = pageReplies()[route];
    const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
    await page.open(where);
    assert.ok(page.byId(rows).children.length > 0, route);
    if (sheet !== "") {
      await page.click(page.byId(rows).querySelector("button"));
      assert.equal(page.byId(sheet).open, true, route);
    }
    page.replies[route] = locked;
    await page.pass(61_000);
    assert.deepEqual([page.byId(rows).children.length, sheet === "" ? false : page.byId(sheet).open], [0, false], route);
    assert.match(page.text(status), /The hub's locked down/, route);
    page.replies[route] = good;
    await page.pass(61_000);
    assert.ok(page.byId(rows).children.length > 0, route);
    assert.equal(page.text(status), "", route);
  }
});

test("deleting something that's slow to go shuts nothing he's opened since, and a no is said on the card, not in another one's sheet", async () => {
  /** @type {any} */
  const replies = pageReplies();
  const [spool, part, project] = [replies["/api/filament"].spools[0].id, replies["/api/parts"].parts[0].id, replies["/api/projects/making"].projects[0].id];
  const rows = replies["/api/workshop-log/all"].rows;
  const at = rows.findIndex((/** @type {any} */ one) => one.book === "log");
  /** @type {[string, string, (page: any) => any, (page: any) => any, string, string, string, string, () => Response, string, string][]} */
  const deletes = [
    ["a spool", "workshop/filament", (page) => page.byId("filament-rows").querySelectorAll("button")[0], (page) => page.byId("filament-rows").querySelectorAll("button")[1], "filament-sheet", "filament-shop", "filament-remove", `DELETE /api/filament/spools/${spool}`, () => replied(200, {}), "filament-sheet-status", "filament-status"],
    ["a part", "parts", (page) => page.byId("parts-list").querySelectorAll("button")[2], (page) => page.byId("parts-new"), "parts-sheet", "parts-place", "parts-remove", `DELETE /api/parts/${part}`, () => replied(200, { view: pageReplies()["/api/parts"] }), "parts-form-status", "parts-status"],
    ["a project", "projects", (page) => page.byId("making-list").children[0], (page) => page.byId("making-list").children[1], "making-sheet", "making-notes", "making-delete", `DELETE /api/projects/making/${project}`, () => replied(200, { removed: project }), "making-sheet-status", "making-status"],
    ["a log entry", "workshop/log", (page) => page.byId("worklog-rows").querySelectorAll("button")[at], (page) => page.byId("worklog-rows").querySelectorAll("button")[at + 1], "worklog-sheet", "worklog-notes", "worklog-remove", `DELETE /api/workshop-log/${rows[at].entry.id}`, () => replied(200, {}), "worklog-sheet-status", "worklog-status"],
  ];
  for (const [name, where, open, other, sheet, field, button, route, good, status, card] of deletes) {
    /** @type {((response: Response) => void)[]} */
    const answers = [];
    const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), [route]: (/** @type {any} */ _ask, /** @type {AbortSignal} */ signal) => new Promise((done, refuse) => {
      answers.push(done);
      signal?.addEventListener("abort", () => refuse(signal.reason));
    }) } });
    const remove = async () => {
      const before = answers.length;
      for (let tap = 0; tap < 2 && answers.length === before; tap++) await page.click(button);
      assert.equal(answers.length, before + 1, name);
    };
    await page.open(where);
    await page.click(open(page));
    await remove();
    await page.pass(saveWaitMs);
    assert.match(page.text(status), /couldn't be reached|Couldn't reach/, `${name}: given up on`);
    await remove();
    await page.back();
    await page.click(other(page));
    page.byId(field).value = "Another";
    answers[1](replied(500, { error: "no room" }));
    await page.settle();
    assert.match(page.text(card), /no room/, name);
    assert.equal(page.text(status), "", `${name}: nothing's said in the wrong sheet`);
    await page.back();
    await page.click(open(page));
    await remove();
    await page.back();
    answers.at(-1)?.(replied(500, { error: "no space" }));
    await page.settle();
    assert.match(page.text(card), /no space/, `${name}: with its sheet shut and no other open`);
    await page.click(open(page));
    await remove();
    await page.back();
    await page.click(other(page));
    answers.at(-1)?.(good());
    await page.settle();
    assert.deepEqual([page.byId(sheet).open, page.byId(field).value], [true, "Another"], `${name}: what's open is left alone`);
  }
});

test("something logged that the hub refuses or never answers is said on the card once he's left, and what he'd typed, a title or a photo, is said to be unsaved when he's back", async () => {
  const entry = slow();
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/notebook": (/** @type {any} */ _ask, /** @type {AbortSignal} */ signal) => new Promise((_done, refuse) => signal?.addEventListener("abort", () => refuse(signal.reason))) } });
  await page.open("workshop/log");
  const send = async () => {
    page.byId("notebook-form").dispatchEvent(pageEvent("submit"));
    await page.settle();
  };
  await page.click("notebook-new");
  await page.click(page.byId("notebook-form").querySelector('input[name="notebook-kind"][value="board"]'));
  page.byId("notebook-title").value = "Blink board";
  await send();
  await page.back();
  await page.click("notebook-new");
  assert.equal(page.text("notebook-form-status"), "Saving...", "it's still going, so it isn't said to be unsaved");
  await page.back();
  await page.pass(saveWaitMs);
  assert.equal(page.text("worklog-status"), "Couldn't reach the API. What you've typed is still here. Tap Add a note to try again.");
  await page.click("notebook-new");
  assert.deepEqual([page.byId("notebook-title").value, page.text("notebook-form-status")], ["Blink board", halfTypedWords]);
  page.replies["POST /api/notebook"] = entry.reply;
  page.byId("notebook-brain").checked = false;
  await send();
  page.byId("notebook-notes").value = "typed while it was going";
  entry.answer(replied(201, { entry: { id: "0123456789ab" } }));
  await page.settle();
  assert.deepEqual([page.byId("notebook-sheet").open, page.byId("notebook-notes").value, page.text("notebook-form-status")], [true, "typed while it was going", stillTypingWords]);
  page.byId("notebook-title").value = "";
  page.byId("notebook-notes").value = "";
  page.byId("notebook-photos").files = [new File(["front"], "photo.jpg", { type: "image/jpeg" })];
  await page.back();
  await page.click("notebook-new");
  assert.equal(page.text("notebook-form-status"), halfTypedWords, "a photo picked counts too");
});

test("sending to the brain that never answers ends, and says the entry was saved but not sent", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/notebook": () => replied(201, { entry: { id: "0123456789ab" } }), "POST /api/notebook/0123456789ab/brain": (/** @type {any} */ _ask, /** @type {AbortSignal} */ signal) => new Promise((_done, refuse) => signal?.addEventListener("abort", () => refuse(signal.reason))) } });
  await page.open("workshop/log");
  await page.click("notebook-new");
  await page.click(page.byId("notebook-form").querySelector('input[name="notebook-kind"][value="board"]'));
  page.byId("notebook-title").value = "Blink board";
  page.byId("notebook-brain").checked = true;
  page.byId("notebook-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  await page.pass(saveWaitMs);
  assert.equal(page.text("worklog-status"), "Saved. Not sent to the brain: the API couldn't be reached.");
});

test("a project's next step that fails, or never saves, says so where he is, keeps his words, and Clear is never taken for a save of what he'd typed", async () => {
  const { projects } = pageReplies()["/api/projects"];
  const route = `PUT /api/projects/${projects[0].owner}/${projects[0].name}/next`;
  /** @type {((response: Response) => void)[]} */
  const answers = [];
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), [route]: (/** @type {any} */ _ask, /** @type {AbortSignal} */ signal) => new Promise((done, refuse) => {
    answers.push(done);
    signal?.addEventListener("abort", () => refuse(signal.reason));
  }) } });
  await page.open("projects/list");
  const card = (/** @type {number} */ index) => page.byId("projects-list").querySelectorAll("button")[index];
  const save = async () => {
    page.byId("project-next-form").dispatchEvent(pageEvent("submit"));
    await page.settle();
  };
  await page.click(card(0));
  page.byId("project-next-text").value = "Half typed";
  await save();
  await page.pass(saveWaitMs);
  assert.equal(page.text("project-next-status"), "Couldn't reach the API. Your words are still here.");
  await save();
  answers[1](replied(500, { error: "no room" }));
  await page.settle();
  assert.deepEqual([page.text("project-next-status"), page.byId("project-next-text").value], ["Couldn't save it: no room. Your words are still here.", "Half typed"]);
  await save();
  await page.click("project-back");
  await page.pass(5);
  answers[2](replied(500, { error: "no room" }));
  await page.settle();
  assert.equal(page.text("projects-status"), `${projects[0].name}: Couldn't save it: no room. Your words are still here.`);
  await page.click(card(0));
  assert.equal(page.byId("project-next-text").value, "Half typed");
  await save();
  answers[3](replied(200, { next: { text: "Half typed", at: "2026-12-14T08:05:00.000Z" } }));
  await page.settle();
  await page.click("project-back");
  await page.pass(5);
  await page.click(card(0));
  assert.equal(page.text("project-next-status"), "", "saved, so not half typed");
  page.byId("project-next-text").value = "Later on";
  await save();
  await page.click("project-back");
  await page.pass(5);
  answers[4](replied(200, { next: { text: "Something else", at: "2026-12-14T08:06:00.000Z" } }));
  await page.settle();
  await page.click(card(0));
  assert.deepEqual([page.byId("project-next-text").value, page.text("project-next-status")], ["Something else", ""], "saved after he'd left, and changed on another screen since");
  page.byId("project-next-text").value = "Another";
  await page.click("project-next-clear");
  await page.click("project-back");
  await page.pass(5);
  answers[5](replied(200, { next: null }));
  await page.settle();
  await page.click(card(0));
  assert.deepEqual([page.byId("project-next-text").value, page.text("project-next-status")], ["Another", halfTypedWords], "the old one's cleared, and what he'd typed since is still his");
});

test("an idea typed while the last one's being sent isn't wiped when that one's in", async () => {
  const idea = slow();
  const page = await openPage({ features: { ...featuresOf("all"), memoryUpload: true }, replies: { ...pageReplies(), "POST /api/memory/inbox": idea.reply } });
  await page.open("projects/list");
  await page.click(page.byId("projects-list").querySelectorAll("button")[0]);
  page.byId("project-idea-text").value = "First idea";
  page.byId("project-idea-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  page.byId("project-idea-text").value = "Second idea";
  idea.answer(replied(201, {}));
  await page.settle();
  assert.deepEqual([page.byId("project-idea-text").value, page.text("project-idea-status")], ["Second idea", "Sent to the brain's inbox."]);
});

test("a new project's name is kept for the thing it was for, and one that's been started leaves nothing half typed behind", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/projects/making": () => replied(201, { project: { ...pageReplies()["/api/projects/making"].projects[0], id: "0a0b0c1f", name: "Half typed" } }) } });
  await page.open("projects");
  await page.click("making-new");
  page.byId("addto-name").value = "Half typed";
  await page.back();
  await page.open("workshop/models");
  const addModel = async () => {
    await page.click(page.byId("modellib-rows").querySelector("button"));
    await page.click("modellib-project");
  };
  await addModel();
  assert.deepEqual([page.byId("addto-name").value, page.text("addto-status")], ["", ""], "not the name typed for another project");
  page.byId("addto-name").value = "Desk clip";
  page.byId("addto-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.match(page.text("addto-status"), /^Started /);
  const again = async () => {
    await page.back();
    if (page.byId("modellib-sheet").open) await page.click("modellib-project");
    else await addModel();
    return [page.byId("addto-name").value, page.text("addto-status")];
  };
  assert.deepEqual(await again(), ["", ""]);
  page.byId("addto-name").value = "Desk clip";
  page.byId("addto-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  page.byId("addto-name").value = "Desk clip";
  assert.deepEqual(await again(), ["Desk clip", halfTypedWords], "the same name typed again is another one");
});

test("a project that couldn't be saved or started isn't spoken of once guests are here", async () => {
  /** @type {any} */
  let making = pageReplies()["/api/projects/making"];
  const { projects } = making;
  const [put, post] = [slow(), slow()];
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/projects/making": () => making, [`PUT /api/projects/making/${projects[0].id}`]: put.reply, "POST /api/projects/making": post.reply } });
  await page.open("projects");
  await page.click(page.byId("making-list").children[0]);
  page.byId("making-notes").value = "Half typed";
  page.byId("making-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  await page.back();
  await page.click("making-new");
  page.byId("addto-name").value = "A present";
  page.byId("addto-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  await page.back();
  making = { ...making, guest: true, projects: [] };
  await page.pass(61_000);
  put.answer(replied(500, { error: "no room" }));
  post.answer(replied(500, { error: "no room" }));
  await page.settle();
  assert.doesNotMatch(page.text("making-status"), /Walker|present|no room/);
});

test("a code found while he's typing a part says which it is and leaves his words, and words typed for one code aren't put in another's form", async () => {
  /** @type {any} */
  let found = { part: null };
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/parts/lookup": () => found } });
  await page.open("parts");
  const look = async (/** @type {string} */ code) => {
    page.byId("parts-code").value = code;
    page.byId("parts-find").dispatchEvent(pageEvent("submit"));
    await page.settle();
  };
  await look("5012345678900");
  page.byId("parts-name").value = "Half typed";
  await page.back();
  await look("5012345678917");
  assert.deepEqual([page.byId("parts-name").value, page.byId("parts-form-code").value, page.text("parts-form-status")], ["", "5012345678917", "Not in the drawer yet: give it a name to add it."]);
  await page.back();
  await look("5012345678900");
  assert.deepEqual([page.byId("parts-name").value, page.byId("parts-form-code").value], ["Half typed", "5012345678900"]);
  const [part] = pageReplies()["/api/parts"].parts;
  found = { part };
  await look("5012345678924");
  assert.deepEqual([page.byId("parts-sheet").open, page.byId("parts-name").value, page.text("parts-form-status")], [true, "Half typed", `5012345678924 is in the drawer already: ${part.name}.`]);
  await page.back();
  await look("5012345678924");
  assert.match(page.text("parts-status"), new RegExp(`^Found: ${part.name}`));
  assert.equal(page.byId("parts-list").children.length, 1, "and it's the one the list shows");
});

test("Save tapped twice on a new part sends it once", async () => {
  const part = slow();
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/parts": part.reply } });
  await page.open("parts");
  await page.click("parts-new");
  page.byId("parts-name").value = "LED red";
  for (let tap = 0; tap < 2; tap++) page.byId("parts-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.equal(page.asks.filter((one) => one.method === "POST" && one.path === "/api/parts").length, 1);
});

test("what's asked of Claude is sent once: words typed while it's going stay, and once it's sent the box is empty and nothing's half typed", async () => {
  const ask = slow();
  const state = { guest: false, claude: true, running: true, jarvis: true, today: 0, most: 20, work: null, failed: null, design: null };
  const page = await openPage({ features: { ...featuresOf("all"), modelDesign: true }, replies: { ...pageReplies(), "/api/design": state, "POST /api/design/say": { did: "unknown", claude: true }, "POST /api/design/ask": ask.reply } });
  const send = async () => {
    page.byId("design-form").dispatchEvent(pageEvent("submit"));
    await page.settle();
    page.byId("design-claude").click();
    await page.settle();
  };
  await page.open("workshop/models");
  await page.click("modellib-design");
  page.byId("design-text").value = "a hook for the hall";
  await send();
  page.byId("design-text").value = "a hook for the hall, 30 mm wide";
  ask.answer(replied(202, {}));
  await page.settle();
  assert.equal(page.byId("design-text").value, "a hook for the hall, 30 mm wide");
  page.replies["POST /api/design/ask"] = () => replied(202, {});
  await send();
  assert.equal(page.byId("design-text").value, "");
  await page.back();
  await page.click("modellib-design");
  assert.deepEqual([page.byId("design-text").value, page.text("design-status")], ["", ""]);
  await page.back();
  const searched = async () => {
    await page.click("models-design");
    return [page.byId("design-text").value, page.text("design-status")];
  };
  const words = await searched();
  assert.notEqual(words[0], "", "what he searched for is there to ask for");
  await send();
  assert.equal(page.byId("design-text").value, "");
  await page.back();
  assert.deepEqual(await searched(), words, "the same words searched for again, though the box was left empty");
});

test("Ask pressed before the designer's been read looks again, and a second tap to close doesn't last to the next opening", async () => {
  const design = { title: "Hall hook", request: "a hook", params: [], rev: 3, ready: true, rendering: false, error: null, saved: "0000000a", unsaved: true, triangles: 240, bytes: 12_084, file: "hall-hook.stl", remix: null, chips: [], share: true, shareWhy: null };
  /** @type {any} */
  let state = offline;
  const page = await openPage({ features: { ...featuresOf("all"), modelDesign: true }, replies: { ...pageReplies(), "/api/design": () => state, "DELETE /api/design": () => ((state = { ...state, design: null }), { closed: true }) } });
  await page.open("workshop/models");
  await page.click("modellib-design");
  state = { guest: false, running: true, jarvis: true, today: 0, most: 20, work: null, failed: null, design };
  page.byId("design-text").value = "a hook for the hall";
  page.byId("design-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual([page.text("design-name"), page.byId("design-text").value], ["Hall hook", "a hook for the hall"]);
  await page.click("design-close");
  assert.equal(page.text("design-close"), sureCloseWords, "one in his models, changed since, isn't thrown away on one tap");
  await page.back();
  await page.click("modellib-design");
  assert.equal(page.text("design-close"), closeWords);
  await page.click("design-close");
  assert.equal(page.asks.some((one) => one.method === "DELETE"), false);
});

test("a log entry half typed keeps its ticks and its model, shows what went wrong with it, and is kept for its own book's entry", async () => {
  /** @type {any} */
  const replies = pageReplies();
  const log = replies["/api/workshop-log/all"];
  const at = log.rows.findIndex((/** @type {any} */ one) => one.book === "log" && one.entry.print !== null);
  const twin = log.rows.findIndex((/** @type {any} */ one) => one.book === "notebook");
  const rows = structuredClone(log.rows);
  rows[twin].entry.id = rows[at].entry.id;
  const models = replies["/api/model-library"].models.filter((/** @type {any} */ one) => one.id !== rows[at].entry.model?.id);
  const page = await openPage({ features: featuresOf("all"), replies: { ...replies, "/api/workshop-log/all": { ...log, rows } } });
  await page.open("workshop/log");
  const open = async (/** @type {number} */ index) => {
    await page.click(page.byId("worklog-rows").querySelectorAll("button")[index]);
    await page.settle();
  };
  await open(at);
  page.byId("worklog-worked").value = "partly";
  page.byId("worklog-worked").dispatchEvent(pageEvent("change"));
  const [first] = page.byId("worklog-wrong").querySelectorAll("input");
  first.checked = !first.checked;
  page.byId("worklog-model").value = `library:${models[0].id}`;
  const typed = [first.checked, `library:${models[0].id}`];
  await page.back();
  await open(twin);
  assert.deepEqual([page.text("worklog-sheet-status"), page.shown("worklog-wrong")], ["", false], "the notebook's entry with the same id is another one");
  await page.back();
  await open(at);
  assert.deepEqual([page.byId("worklog-wrong").querySelectorAll("input")[0].checked, page.byId("worklog-model").value, page.byId("worklog-worked").value], [...typed, "partly"]);
  assert.equal(page.shown("worklog-wrong"), true);
});

test("what came of a photo or the brain is said on the entry it was for, or on the card by its name once another's open", async () => {
  /** @type {any} */
  const replies = pageReplies();
  const { rows } = replies["/api/workshop-log/all"];
  const at = rows.findIndex((/** @type {any} */ one) => one.book === "log" && one.sentAt === null);
  const brain = slow();
  const page = await openPage({ features: featuresOf("all"), replies: { ...replies, [`POST /api/workshop-log/${rows[at].entry.id}/brain`]: brain.reply } });
  await page.open("workshop/log");
  const open = (/** @type {number} */ index) => page.click(page.byId("worklog-rows").querySelectorAll("button")[index]);
  await open(at);
  await page.click("worklog-brain");
  await page.back();
  await open(at === 0 ? 1 : 0);
  brain.answer(replied(500, { error: "no room" }));
  await page.settle();
  assert.equal(page.text("worklog-sheet-status"), "");
  assert.match(page.text("worklog-status"), new RegExp(`^${rows[at].entry.title}: .*no room`));
});
