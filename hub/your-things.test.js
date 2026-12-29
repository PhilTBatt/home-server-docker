// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { cardsFirst } from "./deckbuilder-card.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";

test("Projects has a view for each of its cards that's on, and none of them asks before its view is open", async () => {
  const of = async (/** @type {Record<string, boolean>} */ features) => {
    const page = await openPage({ features, replies: pageReplies() });
    await page.open("projects");
    return { page, names: page.shown("segments-projects") ? page.byId("segments-projects").children.map((/** @type {any} */ one) => one.textContent) : [] };
  };
  assert.deepEqual((await of({})).names, [], "what he's making is always there");
  assert.deepEqual((await of({ projects: true })).names, ["Making", "Code"]);
  assert.deepEqual((await of({ deckbuilder: true })).names, ["Making", "Card game"]);
  assert.deepEqual((await of({ projects: true, catchUp: true })).names, ["Making", "Code", "Where was I?"]);
  const { page, names } = await of(featuresOf("all"));
  assert.deepEqual(names, ["Making", "Code", "Card game", "Where was I?"]);
  assert.deepEqual([page.asked("/api/deckbuilder"), page.asked("/api/catch-up")], [0, 0]);
  await page.open("projects/catch-up");
  assert.deepEqual([page.asked("/api/catch-up"), page.shown("catch-up"), page.shown("projects-card")], [1, true, false]);
});

test("a project's own page is a level of its own: back, or All projects, goes to the list", async () => {
  const page = await openPage({ features: { projects: true }, replies: pageReplies(), hash: "#projects/list" });
  const at = page.view.history.at;
  for (const way of ["back", "button"]) {
    await page.click(page.byId("projects-list").querySelector("button"));
    assert.deepEqual([page.shown("project-page"), page.shown("projects-list"), page.view.history.at], [true, false, at + 1], way);
    if (way === "back") await page.back();
    else await page.click("project-back");
    await page.pass(5);
    assert.deepEqual([page.shown("project-page"), page.shown("projects-list"), page.view.history.at], [false, true, at], way);
  }
  await page.back();
  assert.equal(page.shown("page-workshop"), true);
});

test("the card game's data shows five cards and See all, its elements are a dropdown, and choosing one asks the hub for it", async () => {
  const replies = pageReplies();
  const view = /** @type {any} */ (replies["/api/deckbuilder"]);
  const cards = Array.from({ length: 12 }, (_, at) => ({ ...view.cards[0], id: `card-${at}` }));
  const page = await openPage({ features: { deckbuilder: true }, replies: { ...replies, "/api/deckbuilder": { ...view, cards } } });
  await page.open("projects/cards");
  const shown = () => page.byId("deckbuilder-cards").querySelectorAll(".deckbuilder-card").length;
  assert.deepEqual([shown(), page.text("deckbuilder-all"), page.text("deckbuilder-element")], [cardsFirst, "See all 12 cards", "All elements"]);
  await page.click("deckbuilder-all");
  assert.equal(shown(), 12);
  await page.click("deckbuilder-element");
  const options = page.byId("pick-options").children;
  assert.deepEqual(options.map((/** @type {any} */ one) => one.querySelector(".option-name").textContent), ["All elements", ...view.elements.map((/** @type {any} */ one) => one.element)]);
  await page.click(options[1]);
  const element = view.elements[0].element;
  assert.ok(page.asks.some((one) => one.path === `/api/deckbuilder?element=${element}`));
  assert.deepEqual([page.text("deckbuilder-element"), shown()], [`Element: ${element}`, cardsFirst]);
});

test("a card is changed in a sheet, which a refresh leaves alone, and which closes only once the hub has taken it", async () => {
  const page = await openPage({ features: { deckbuilder: true }, replies: pageReplies() });
  await page.open("projects/cards");
  const change = page.byId("deckbuilder-cards").querySelector(".deckbuilder-edit-button");
  await page.click(change);
  const name = page.byId("deckbuilder-edit").querySelector("input");
  assert.equal(page.byId("deckbuilder-edit").open, true);
  name.value = "A new name";
  page.forget();
  await page.pass(61_000);
  assert.deepEqual([page.asked("/api/deckbuilder"), name.value], [0, "A new name"]);
  for (const path of Object.keys(page.replies)) if (path.startsWith("/api/deckbuilder")) delete page.replies[path];
  await page.click("deckbuilder-edit-save");
  assert.equal(page.byId("deckbuilder-edit").open, true);
  assert.match(page.text("deckbuilder-edit-status"), /^Couldn't change it: switched off/);
  page.replies["/api/deckbuilder"] = pageReplies()["/api/deckbuilder"];
  await page.click(page.byId("deckbuilder-edit").querySelector(".sheet-close"));
  await page.pass(61_000);
  assert.ok(page.asked("/api/deckbuilder") > 0, "and once it's closed the card keeps up again");
});

test("logging something is a sheet behind the Log's +: what's wrong shows in it with the words kept, and it closes when the hub has it", async () => {
  const page = await openPage({ features: {}, replies: { ...pageReplies(), "POST /api/notebook": offline }, hash: "#notebook" });
  assert.deepEqual([page.shown("page-workshop"), page.shown("view-workshop-log"), page.shown("notebook-new")], [true, true, true], "the old page's link lands on the Log");
  await page.click("notebook-new");
  assert.equal(page.byId("notebook-sheet").open, true);
  const save = async () => {
    page.byId("notebook-form").requestSubmit();
    await page.settle();
  };
  await save();
  assert.notEqual(page.text("notebook-form-status"), "");
  page.byId("notebook-title").value = "The sensor board";
  await save();
  assert.match(page.text("notebook-form-status"), /^Couldn't reach the API/);
  assert.deepEqual([page.byId("notebook-sheet").open, page.byId("notebook-title").value], [true, "The sensor board"]);
  page.replies["POST /api/notebook"] = () => replied(201, { entry: { id: "ab".repeat(4) } });
  await save();
  assert.deepEqual(page.asks.findLast((one) => one.method === "POST" && one.path === "/api/notebook")?.body, { kind: "board", title: "The sensor board", notes: "" });
  assert.equal(page.byId("notebook-sheet").open, false);
  assert.match(page.text("worklog-status"), /^Saved\./);
  assert.equal(page.asks.at(-1)?.path, "/api/workshop-log/all", "and the list is read again");
  await page.open("workshop/print");
  assert.equal(page.shown("notebook-new"), false, "the + is only on the Log");
});

test("losing the signal once an entry's saved says what didn't go, and never asks for it to be saved again", async () => {
  const id = "0123456789ab";
  const all = pageReplies()["/api/workshop-log/all"];
  const page = await openPage({ features: {}, replies: { ...pageReplies(), "/api/workshop-log/all": { ...all, brain: true }, "POST /api/notebook": () => replied(201, { entry: { id } }), [`POST /api/notebook/${id}/brain`]: offline } });
  await page.open("workshop/log");
  await page.click("notebook-new");
  page.byId("notebook-title").value = "Lamp driver";
  page.byId("notebook-brain").checked = true;
  page.byId("notebook-form").requestSubmit();
  await page.settle();
  assert.deepEqual([page.byId("notebook-sheet").open, page.text("notebook-form-status"), page.text("worklog-status")], [false, "", "Saved. Not sent to the brain: the API couldn't be reached."]);
});

test("a part is added or edited in a sheet, an unknown code opens it filled in, and its problems are said inside it", async () => {
  const page = await openPage({ features: { parts: true }, replies: { ...pageReplies(), "/api/parts/lookup": { part: null } } });
  await page.open("parts");
  const save = async () => {
    page.byId("parts-form").requestSubmit();
    await page.settle();
  };
  await page.click("parts-new");
  assert.deepEqual([page.byId("parts-sheet").open, page.text("parts-form-title"), page.shown("parts-remove")], [true, "New part", false]);
  await save();
  assert.notEqual(page.text("parts-form-status"), "");
  await page.back();
  page.byId("parts-code").value = "ABC-123";
  page.byId("parts-find").requestSubmit();
  await page.settle();
  assert.deepEqual([page.byId("parts-sheet").open, page.byId("parts-form-code").value, page.text("parts-form-status")], [true, "ABC-123", "Not in the drawer yet: give it a name to add it."]);
  await page.click(page.byId("parts-sheet").querySelector(".sheet-close"));
  await page.pass(5);
  const edit = page.byId("parts-list").querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === "Edit");
  await page.click(edit);
  assert.deepEqual([page.byId("parts-sheet").open, page.shown("parts-remove")], [true, true]);
  const view = /** @type {any} */ (pageReplies()["/api/parts"]);
  page.replies[`PATCH /api/parts/${view.parts[0].id}`] = { view };
  page.byId("parts-place").value = "B2";
  await save();
  assert.deepEqual([page.byId("parts-sheet").open, page.text("parts-status")], [false, "Saved."]);
});
