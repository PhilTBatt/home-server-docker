// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { damagedWords, isRoutinesView, nextLines, routineLines, routinesNote, startAsk, startLine, turnWords } from "./routines-card.js";
import { wiringProblems } from "./card-wiring.js";
import { pageEvent } from "./page-dom.js";
import { openPage } from "./page-rig.js";

const routine = { id: "0a1b2c3d", name: "I'm heading out", steps: ["I'm up", "keep the trains up"], createdAt: "2026-12-08T12:00:00.000Z" };
const fixture = { most: 20, mostSteps: 5, routines: [routine] };

test("the API's answer to GET /routines is taken, and anything else is refused", () => {
  assert.ok(isRoutinesView(fixture));
  assert.ok(isRoutinesView({ most: 20, mostSteps: 5, routines: [] }));
  for (const bad of [null, [], {}, { ...fixture, most: "20" }, { ...fixture, routines: [{ ...routine, steps: [] }] }, { ...fixture, routines: [{ ...routine, steps: [5] }] }, { ...fixture, routines: [{ ...routine, name: null }] }]) assert.equal(isRoutinesView(bad), false, JSON.stringify(bad));
});

test("each routine is its name, then its steps numbered in order", () => {
  assert.deepEqual(routineLines(routine), { head: '"I\'m heading out"', steps: '1. "I\'m up"  2. "keep the trains up"' });
});

test("the note says how many of the most, how to run one, and how to make the first", () => {
  assert.equal(routinesNote(fixture), "1 of 20. Say a routine's name in the room and Jarvis does its steps in turn, or set a time and he starts it himself. Ask him to change or remove one.");
  assert.match(routinesNote({ most: 20, mostSteps: 5, routines: [] }), /^No routines yet\. Ask Jarvis to make one/);
});

test("the routines go in only as text, and the card is wired into the Jarvis page behind its flag", () => {
  const code = readFileSync(new URL("./routines-card.js", import.meta.url), "utf8");
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML|\.html\(/.test(code));
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  for (const id of ["routines-card", "routines-status", "routines-list", "routines-next", "routines-said", "routines-sheet", "routines-form", "routines-days", "routines-office", "routines-at", "routines-save"]) assert.equal(html.split(`id="${id}"`).length, 2, id);
  assert.match(html, /<section id="routines-card"[^>]* hidden>/);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /import \{ loadRoutines, showRoutines \} from "\.\/routines-card\.js";/);
  assert.match(app, /showRoutines\(features\.routines === true, sheets\);/);
  assert.deepEqual(wiringProblems("routines-card", "routines", "loadRoutines"), []);
});

const today = { day: "2026-12-14", at: "08:20", when: "today" };
const monday = { day: "2026-12-21", at: "08:20", when: "Monday" };
/** @type {import("./routines-card.js").RoutineView} */
const starting = { ...routine, start: { days: "office", at: "08:20" }, next: monday, skipped: [today] };

test("when a routine starts itself is read strictly, and an API without it is still read", () => {
  assert.ok(isRoutinesView({ ...fixture, offices: true, next: { id: starting.id, name: starting.name, ...monday }, routines: [starting, routine] }));
  assert.ok(isRoutinesView({ ...fixture, offices: false, next: null, routines: [{ ...starting, next: null, skipped: [], missed: "08:20" }] }));
  for (const bad of [{ start: { days: "never", at: "08:20" } }, { start: { days: "toString", at: "08:20" } }, { start: { days: "daily" } }, { next: undefined }, { next: { day: "2026-12-14" } }, { skipped: undefined }, { skipped: [{ at: 5 }] }, { missed: 5 }]) assert.equal(isRoutinesView({ ...fixture, routines: [{ ...starting, ...bad }] }), false, JSON.stringify(bad));
  assert.equal(isRoutinesView({ ...fixture, next: monday }), false);
});

test("each routine says when it starts itself, what's next and what's skipped are said at the top, and one that didn't get to start says so", () => {
  assert.equal(startLine(routine, true), "");
  assert.equal(startLine(starting, true), "Starts itself at 08:20 on office days.");
  assert.equal(startLine(starting, false), "Starts itself at 08:20 on office days. Office days are off in the hub, so it never does.");
  assert.equal(startLine({ ...starting, start: { days: "daily", at: "23:00" }, missed: "08:20" }, false), "Starts itself at 23:00 every day. It didn't start at 08:20 today: Jarvis was off or busy, or the house was resting.");
  assert.equal(turnWords({ ...monday, when: "tomorrow" }), "08:20 tomorrow");
  const view = { ...fixture, next: { id: starting.id, name: "Heading out", ...monday }, routines: [{ ...starting, name: "Heading out" }, routine] };
  assert.deepEqual(nextLines(view).map((line) => [line.words, line.skip, line.turn.day]), [["Next: Heading out, 08:20 on Monday", true, "2026-12-21"], ["Skipped: Heading out, 08:20 today", false, "2026-12-14"]]);
  assert.deepEqual(nextLines({ ...fixture, next: null }), []);
  assert.deepEqual([startAsk("never", ""), startAsk("daily", "08:20"), startAsk("daily", "08:20:00"), startAsk("office", "")], [{ days: "never" }, { days: "daily", at: "08:20" }, { days: "daily", at: "08:20" }, "Pick a time."]);
});

test("on the page: Skip and Put back go to the hub for that day, and the sheet sets, changes and clears a start", async () => {
  let view = { ...fixture, offices: true, next: /** @type {any} */ ({ id: starting.id, name: "Heading out", ...monday }), routines: [{ ...starting, name: "Heading out" }, { ...routine, id: "1a1b2c3d", name: "Film night" }] };
  /** @type {unknown} */
  let answer = { routine };
  const page = await openPage({ features: { routines: true }, replies: { "/api/routines": () => view, "/api/routines/0a1b2c3d/skip": () => answer, "/api/routines/0a1b2c3d/start": () => answer, "/api/routines/1a1b2c3d/start": () => answer }, hash: "#jarvis/routines" });
  const sent = () => page.asks.filter((one) => one.method !== "GET").map((one) => [one.method, one.path, one.body]);
  const buttons = (/** @type {string} */ list) => page.byId(list).querySelectorAll("button");
  assert.deepEqual(buttons("routines-next").map((/** @type {any} */ one) => [one.textContent, one.getAttribute("aria-label")]), [["Skip", "Skip Heading out, 08:20 on Monday"], ["Put back", "Put back Heading out, 08:20 today"]]);
  await page.click(buttons("routines-next")[0]);
  await page.click(buttons("routines-next")[1]);
  assert.deepEqual(sent(), [["POST", "/api/routines/0a1b2c3d/skip", { day: "2026-12-21", skip: true }], ["POST", "/api/routines/0a1b2c3d/skip", { day: "2026-12-14", skip: false }]]);
  answer = new Response(JSON.stringify({ error: "It isn't due to start then, or that time has gone" }), { status: 409 });
  await page.click(buttons("routines-next")[1]);
  assert.equal(page.text("routines-said"), "Couldn't do that: It isn't due to start then, or that time has gone.");

  page.forget();
  answer = { routine };
  assert.deepEqual(buttons("routines-list").map((/** @type {any} */ one) => one.textContent), ["Change", "Set a time"]);
  await page.click(buttons("routines-list")[1]);
  assert.deepEqual([page.byId("routines-sheet").open, page.byId("routines-days").value, page.byId("routines-at-row").hidden], [true, "never", true]);
  page.byId("routines-days").value = "weekdays";
  page.byId("routines-days").dispatchEvent(pageEvent("change"));
  assert.equal(page.byId("routines-at-row").hidden, false);
  const save = async () => {
    page.byId("routines-form").dispatchEvent(pageEvent("submit"));
    await page.settle();
  };
  await save();
  assert.deepEqual([sent(), page.text("routines-form-status"), page.byId("routines-sheet").open], [[], "Pick a time.", true]);
  page.byId("routines-at").value = "19:30";
  await save();
  assert.deepEqual([sent(), page.byId("routines-sheet").open], [[["PUT", "/api/routines/1a1b2c3d/start", { days: "weekdays", at: "19:30" }]], false]);

  page.forget();
  view = { ...view, offices: false };
  await page.open("jarvis/routines");
  await page.pass(5);
  await page.click(buttons("routines-list")[0]);
  assert.deepEqual([page.byId("routines-days").value, page.byId("routines-at").value], ["office", "08:20"]);
  page.byId("routines-days").value = "never";
  answer = new Response(JSON.stringify({ error: "Only Phil sets when a routine starts itself, on the phone" }), { status: 403 });
  await save();
  assert.deepEqual([sent().at(-1), page.text("routines-form-status"), page.byId("routines-sheet").open], [["PUT", "/api/routines/0a1b2c3d/start", { days: "never" }], "Couldn't save it: Only Phil sets when a routine starts itself, on the phone.", true]);
});

test("a start he was half way through setting is there again if the sheet shut first, and not once it's saved", async () => {
  const view = { ...fixture, offices: true };
  const page = await openPage({ features: { routines: true }, replies: { "/api/routines": view, [`/api/routines/${routine.id}/start`]: { routine } }, hash: "#jarvis/routines" });
  const press = () => page.click(page.byId("routines-list").querySelectorAll("button")[0]);
  const now = () => [page.byId("routines-days").value, page.byId("routines-at").value, page.byId("routines-at-row").hidden, /^What you'd typed is still here/.test(page.text("routines-form-status"))];
  await press();
  assert.deepEqual(now(), ["never", "", true, false]);
  page.byId("routines-days").value = "weekdays";
  page.byId("routines-at").value = "07:07";
  page.byId("routines-sheet").close();
  await page.settle();
  await press();
  assert.deepEqual(now(), ["weekdays", "07:07", false, true]);
  page.byId("routines-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  await page.pass(5);
  await press();
  assert.deepEqual(now(), ["never", "", true, false]);
});

test("with guests here, what's next, what's skipped and what was said about them go with the list", async () => {
  const view = { ...fixture, offices: true, next: { id: starting.id, name: "Heading out", ...monday }, routines: [{ ...starting, name: "Heading out" }] };
  const page = await openPage({ features: { routines: true }, replies: { "/api/routines": view, "/api/routines/0a1b2c3d/skip": () => new Response(JSON.stringify({ error: "That's as many as can be skipped at once" }), { status: 409 }) }, hash: "#jarvis/routines" });
  await page.click(page.byId("routines-next").querySelectorAll("button")[0]);
  assert.deepEqual([page.byId("routines-next").children.length, page.byId("routines-list").children.length, page.text("routines-said")], [2, 1, "Couldn't do that: That's as many as can be skipped at once."]);
  page.replies["/api/routines"] = () => new Response(JSON.stringify({ error: "Routines can't be seen or changed in guest mode" }), { status: 403 });
  await page.open("home");
  await page.pass(60_000, 10_000);
  await page.open("jarvis/routines");
  assert.deepEqual([page.byId("routines-next").children.length, page.byId("routines-list").children.length, page.text("routines-said")], [0, 0, ""]);
  assert.equal(page.text("routines-status"), "Routines can't be seen or changed in guest mode.", "they're hidden, not failing to load");
});

test("a damaged file is said to be damaged, never as no routines yet", async () => {
  const page = await openPage({ features: { routines: true }, replies: { "/api/routines": { ...fixture, next: null, routines: [], damaged: true } }, hash: "#jarvis/routines" });
  await page.settle();
  await page.settle();
  assert.deepEqual([page.text("routines-status"), page.text("routines-said")], [damagedWords, ""]);
});
