// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { iconNames } from "./icons.js";
import { carryView, isLastReply, kindLooks } from "./make-card.js";
import { createOpenThing, damagedWords, goneWords, noStudioWords, unreachedWords, unreadWords } from "./open-thing.js";
import { away, featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { pages } from "./sections.js";

const hour = 3_600_000;
const now = Date.parse("2026-12-14T08:05:00.000Z");
const circuit = { kind: /** @type {const} */ ("circuit"), id: "0a1b2c3d", name: "Night light", changed: away(-2 * hour) };

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @param {string} place
 * @returns {string[]}
 */
const doors = (page, place) => page.page.querySelectorAll(`[data-doors="${place}"] > :not(.is-away)`).filter(page.shown).map((/** @type {any} */ one) => one.querySelector(".pic-name").textContent);

/**
 * @param {unknown} last
 * @param {Record<string, unknown>} [more]
 */
const studios = async (last, more = {}) => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/projects/last": last, ...more } });
  await page.open("studios");
  return page;
};

test("the Workshop opens on Make: Studios across the top, then the tiles, and the last thing worked on waits on the Studios page over the six", async () => {
  const page = await studios({ guest: false, last: circuit });
  assert.deepEqual([page.text("make-carry-title"), page.text("make-carry-line"), page.byId("make-carry-pic").dataset.art], ["Night light", "Circuit, changed 2 hours ago", "bench"]);
  assert.deepEqual(doors(page, "studios"), ["Circuits", "Design", "Robots", "PCs", "Gadgets", "Explainers"]);
  await page.open("workshop");
  assert.deepEqual([page.shown("view-workshop-make"), page.shown("view-workshop-print")], [true, false]);
  assert.deepEqual(doors(page, "workshop"), ["Studios", "Projects", "Parts drawer", "Drive mode", "Build with Jarvis", "Flight tracker"]);
  assert.deepEqual(page.byId("segments-workshop").children.map((/** @type {any} */ one) => one.textContent), ["Make", "Print", "Models", "Filament", "Log"]);
});

test("a page marks itself as a studio with its place alone, and the Studios page draws every one of them, straight after the thing to carry on with", () => {
  const studios = pages.filter((one) => one.place === "studios");
  assert.equal(studios.length, 6);
  assert.ok(studios.every((one) => one.file !== undefined));
  assert.ok(studios.every((one) => one.tab === "workshop" && one.views.length === 0));
  assert.match(readFileSync(new URL("./index.html", import.meta.url), "utf8"), /id="view-workshop-make"[^]*data-doors="workshop"[^]*id="view-workshop-print"/);
  assert.match(readFileSync(new URL("./index.html", import.meta.url), "utf8"), /id="page-studios"[^]*id="make-carry"[^]*id="make-status"[^]*data-doors="studios"/);
});

test("the Menu's tile says it too, and goes back to what the place is for when there's nothing, or the hub can't say", async () => {
  const line = (/** @type {any} */ page) => page.page.querySelector('#menu-places [data-page="workshop"] .pic-line').textContent;
  const views = "Make things";
  for (const [last, says] of /** @type {const} */ ([[{ guest: false, last: circuit }, "Carry on: Night light"], [{ guest: false, last: null }, views], [{ guest: true, last: null }, views], [offline, views], [() => replied(500, { error: "starting" }), views]])) {
    const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/projects/last": last } });
    await page.click("bar-menu");
    assert.equal(line(page), says);
  }
});

test("with nothing made yet, or guests here, there's no line to carry on with and the studios are still there; a read that failed says so", async () => {
  for (const last of [{ guest: false, last: null }, { guest: true, last: null }]) {
    const page = await studios(last);
    assert.deepEqual([page.shown("make-carry"), page.text("make-status"), doors(page, "studios")[0]], [false, "", "Circuits"]);
  }
  const away = await studios(offline);
  assert.deepEqual([away.shown("make-carry"), away.text("make-status")], [false, "Couldn't reach the API."]);
  assert.match((await studios({ guest: false, last: { ...circuit, id: "../etc" } })).text("make-status"), /the reply wasn't one this page knows/);
  assert.match((await studios(() => replied(423, { error: "locked down" }))).text("make-status"), /locked down/);
});

test("guests arriving takes the name off the page and off the Menu's tile at once", async () => {
  const page = await studios({ guest: false, last: circuit });
  const line = () => page.page.querySelector('#menu-places [data-page="workshop"] .pic-line').textContent;
  await page.click("bar-menu");
  assert.equal(line(), "Carry on: Night light");
  /** @type {(value: unknown) => void} */
  let answer = () => {};
  page.replies["/api/projects/last"] = () => new Promise((done) => (answer = done));
  page.replies["/api/mode"] = { ...page.replies["/api/mode"], mode: "guest" };
  await page.pass(11_000);
  assert.deepEqual([page.byId("studios-card").classList.contains("hushed"), line().includes("Night light")], [true, false], "before the hub has said another word");
  answer(replied(200, { guest: true, last: null }));
  await page.settle();
  assert.deepEqual([page.byId("studios-card").classList.contains("hushed"), page.shown("make-carry"), line().includes("Night light")], [false, false, false]);
});

test("carrying on with a circuit tells the hub which one, then opens the studio with the Studios page under it", async () => {
  const page = await studios({ guest: false, last: circuit }, { "PUT /api/circuits/open": { open: circuit.id } });
  await page.click("make-carry");
  await page.settle();
  assert.deepEqual(page.asks.findLast((one) => one.method === "PUT")?.body, { id: circuit.id });
  assert.deepEqual(page.view.left, [{ to: `circuits.html?from=app&open=${circuit.id}`, instead: false, back: "/#studios" }]);
  await page.click(page.page.querySelector('#page-studios [data-page="circuits"]'));
  assert.equal(page.view.left.at(-1)?.to, "circuits.html?from=app", "its tile opens it plainly again");
});

test("one that's been deleted since says so and stays where it was", async () => {
  const page = await studios({ guest: false, last: circuit }, { "PUT /api/circuits/open": () => replied(404, { error: "No circuit with that id" }) });
  await page.click("make-carry");
  await page.settle();
  assert.deepEqual([page.view.left, page.text("make-status")], [[], goneWords]);
  for (const [kind, api] of /** @type {const} */ ([["pc", "pc"], ["design", "forge"], ["robot", "robots"]])) {
    page.replies["/api/projects/last"] = { guest: false, last: { ...circuit, kind } };
    page.replies[`PUT /api/${api}/open`] = () => replied(404, { error: "No such thing" });
    await page.pass(31_000);
    page.byId("make-status").textContent = "";
    await page.click("make-carry");
    await page.settle();
    assert.deepEqual([page.view.left, page.text("make-status")], [[], goneWords], kind);
  }
});

test("one that's in a damaged file isn't called gone: it says the file can't be read, and stays where it was", async () => {
  for (const [kind, api] of /** @type {const} */ ([["circuit", "circuits"], ["pc", "pc"], ["design", "forge"], ["robot", "robots"]])) {
    const page = await studios({ guest: false, last: { ...circuit, kind } }, { [`PUT /api/${api}/open`]: () => replied(409, { error: "The file can't be read", damaged: true }) });
    await page.click("make-carry");
    await page.settle();
    assert.deepEqual([page.view.left, page.text("make-status")], [[], damagedWords], kind);
  }
});

test("carrying on with a print that's running goes to the Print tab, and back comes back here", async () => {
  const page = await studios({ guest: false, last: { kind: "print", id: "aabbccddeeff", name: "Cable clip", changed: away(-hour), now: true } });
  assert.equal(page.text("make-carry-line"), "Printing now");
  await page.click("make-carry");
  await page.settle();
  assert.deepEqual([page.shown("view-workshop-print"), page.view.location.hash], [true, "#workshop/print"]);
  await page.back();
  assert.deepEqual([page.shown("page-studios"), page.view.location.hash], [true, "#studios"]);
});

test("carrying on with a print that's ended opens its entry in the Log, where it can be said whether it worked, and one with no entry opens it from Past prints", async () => {
  const logged = await studios({ guest: false, last: { kind: "print", id: "0123456789ab", name: "Phone stand v3", changed: away(-hour) } });
  await logged.click("make-carry");
  await logged.pass(100);
  assert.deepEqual([logged.shown("view-workshop-log"), logged.byId("worklog-sheet").open, logged.byId("worklog-title").value], [true, true, "Phone stand v3"]);
  const all = pageReplies()["/api/workshop-log/all"];
  const past = await studios({ guest: false, last: { kind: "print", id: "0123456789ab", name: "Hallway hook", changed: away(-hour) } }, { "/api/workshop-log/all": { ...all, rows: [] } });
  await past.click("make-carry");
  await past.pass(100);
  assert.deepEqual([past.byId("worklog-sheet").open, past.byId("printer-past-sheet").open], [false, true]);
  const none = await studios({ guest: false, last: { kind: "print", id: "ffffffffffff", name: "Gone", changed: away(-hour) } });
  await none.click("make-carry");
  await none.pass(100);
  assert.deepEqual([none.shown("workshop-said"), none.text("workshop-said")], [true, goneWords], "at the top of the tab he's landed on, where he can see it");
  await none.open("workshop/print");
  assert.equal(none.shown("workshop-said"), false, "and gone once he moves on");
});

test("a thing that's gone, or a list that can't be read, says so on the tab it takes him to", async () => {
  const model = { kind: "model", id: "ffffffff", name: "Gone", changed: away(-hour) };
  const gone = await studios({ guest: false, last: model });
  await gone.click("make-carry");
  await gone.pass(100);
  assert.deepEqual([gone.shown("workshop-said"), gone.text("workshop-said"), gone.text("make-status")], [true, goneWords, ""]);
  const unread = await studios({ guest: false, last: model }, { "/api/model-library": offline });
  await unread.click("make-carry");
  await unread.pass(100);
  assert.deepEqual([unread.shown("workshop-said"), unread.text("workshop-said")], [true, unreadWords]);
  const past = await studios({ guest: false, last: { ...model, kind: "print", id: "ffffffffffff" } }, { "/api/printer/prints": offline });
  await past.click("make-carry");
  await past.pass(100);
  assert.equal(past.text("workshop-said"), unreadWords, "it may still be in Past prints");
});

test("carrying on with a model opens its sheet over the Models tab, and back closes the sheet, then the tab", async () => {
  const model = /** @type {any} */ (pageReplies()["/api/model-library"]).models[0];
  const page = await studios({ guest: false, last: { kind: "model", id: model.id, name: model.title, changed: away(-hour) } });
  await page.click("make-carry");
  await page.pass(100);
  assert.deepEqual([page.byId("modellib-sheet").open, page.shown("view-workshop-models")], [true, true]);
  await page.back();
  assert.deepEqual([page.byId("modellib-sheet").open, page.shown("view-workshop-models")], [false, true]);
  await page.back();
  assert.equal(page.shown("page-studios"), true);
});

test("each kind says what it is and when, with a picture and a colour the page has", () => {
  const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  for (const look of Object.values(kindLooks)) {
    assert.ok(iconNames.includes(look.icon), look.icon);
    assert.ok(style.includes(`\n.tone-${look.tone} {\n`), look.tone);
  }
  const at = { id: "x1", name: "A thing", changed: away(-2 * hour) };
  assert.deepEqual(/** @type {const} */ (["pc", "design", "robot", "model", "print"]).map((kind) => carryView({ kind, ...at }, now).line), ["PC build, changed 2 hours ago", "Design, changed 2 hours ago", "Robot, changed 2 hours ago", "Model, added 2 hours ago", "Print, ended 2 hours ago"]);
});

test("a reply that isn't one is refused: another kind, a bad id, an empty name, a time that isn't one, or a name while guests are here", () => {
  assert.equal(isLastReply({ guest: false, last: circuit }), true);
  for (const bad of [null, {}, { guest: false }, { guest: true, last: circuit }, ...[{ kind: "constructor" }, { id: "A" }, { name: " " }, { name: "x".repeat(81) }, { changed: "soon" }, { now: 1 }].map((odd) => ({ guest: false, last: { ...circuit, ...odd } }))]) assert.equal(isLastReply(bad), false, JSON.stringify(bad));
});

test("a thing whose studio isn't on this hub, or a hub that can't be reached, says so rather than going nowhere", async () => {
  /** @type {unknown[]} */
  const went = [];
  /** @type {string[][]} */
  const said = [];
  const open = createOpenThing({ go: (route) => went.push(route), studio: (page) => went.push(page), ask: async () => null, visible: async () => true, says: (...words) => said.push(words), entry: async () => "gone", repo: async () => "gone", model: async () => "gone", print: async () => "gone" });
  assert.equal(await open({ kind: "design", id: "x1" }), pages.some((one) => one.id === "forge") ? unreachedWords : noStudioWords);
  assert.equal(await open({ kind: "pc", id: "x1" }), unreachedWords);
  assert.deepEqual([await open({ kind: "model", id: "x1" }), said], [null, [["models", goneWords]]]);
  assert.deepEqual(went.filter((one) => typeof one === "object"), [{ page: "workshop", view: "models" }]);
});
