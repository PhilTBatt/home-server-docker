// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { pageReplies } from "./page-replies.js";
import { pageEvent } from "./page-dom.js";
import { offline, openPage, replied } from "./page-rig.js";
import { capture, isScene, isScenesReply, loadScenes, lookWords, sceneAsk, sceneLine, scenesGuestSays, scenesLockedSays } from "./room-scenes.js";
import { cardRules, guestCards, pageOf, sheets } from "./sections.js";

const fromTheApi = {
  scenes: [
    { id: "gaming", name: "gaming", builtIn: true, changed: false, lights: [{ target: "ceiling", on: false }, { target: "lamps", on: true, brightness: 40, colour: "blue" }], tv: null, music: null },
    { id: "film", name: "film", builtIn: true, changed: true, lights: [{ target: "desk", on: true, brightness: 15, warmth: 100 }], tv: { id: "bedroom", on: true }, music: { play: "spotify:playlist:0123456789abcdefghijkl", device: "Desk speaker", volume: 30 } },
    { id: "reading", name: "reading", builtIn: false, changed: false, lights: [{ target: "desk", on: true, brightness: 60, warmth: 80 }], tv: null, music: null },
  ],
  most: 12,
  tvs: [{ id: "bedroom", name: "bedroom" }],
  parts: { lights: true, tv: true, music: true },
};

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @param {string} method
 * @returns {{ path: string, body: unknown }[]}
 */
function sent(page, method) {
  return page.asks.filter((one) => one.method === method && one.path.startsWith("/api/scenes")).map((one) => ({ path: one.path, body: one.body }));
}

/**
 * @param {Record<string, unknown>} [more]
 */
async function opened(more = {}) {
  const page = await openPage({ features: { lights: true, scenes: true }, replies: { ...pageReplies(), ...more } });
  await page.open("room");
  return page;
}

test("the Scenes card is on My room, there with the scenes, hidden with guests here, and its sheet is one the app knows", () => {
  assert.deepEqual(pageOf("room")?.views.find((view) => view.id === "lights")?.cards, ["lights-card", "wake-card", "scenes-card"]);
  assert.deepEqual([cardRules["scenes-card"]({ scenes: true }), cardRules["scenes-card"]({ lights: true })], [true, false]);
  assert.ok(guestCards.includes("scenes-card"));
  assert.ok(sheets.includes("scene-sheet"));
});

test("each scene is a button that sets it and says what the hub said, with a Change button beside it", async () => {
  const page = await opened({ "POST /api/scenes/film/set": { scene: "film", parts: {}, said: "Film: lights set; the bedroom TV on; Spotify isn't connected." } });
  const rows = page.byId("scenes-list").children;
  assert.deepEqual(rows.map((/** @type {any} */ row) => row.querySelectorAll("button").map((/** @type {any} */ one) => one.getAttribute("aria-label"))), [["Set the room for gaming", "Change the gaming scene"], ["Set the room for film", "Change the film scene"], ["Set the room for reading", "Change the reading scene"]]);
  assert.deepEqual(rows.map((/** @type {any} */ row) => row.querySelector(".rs-line").textContent), ["2 light settings", "1 light setting, the bedroom TV on, music", "1 light setting"]);
  await page.click(rows[1].querySelectorAll("button")[0]);
  assert.deepEqual(sent(page, "POST"), [{ path: "/api/scenes/film/set", body: {} }]);
  assert.equal(page.text("scenes-status"), "Film: lights set; the bedroom TV on; Spotify isn't connected.");
  page.replies["POST /api/scenes/film/set"] = () => replied(423, { error: "locked" });
  await page.click(rows[1].querySelectorAll("button")[0]);
  assert.equal(page.text("scenes-status"), "Couldn't set it: locked.");
  page.replies["POST /api/scenes/film/set"] = offline;
  await page.click(rows[1].querySelectorAll("button")[0]);
  assert.equal(page.text("scenes-status"), "Couldn't reach the API.");
});

test("a new scene is made in a sheet: each light left alone, off or as it is now, a TV, and music by a Spotify link", async () => {
  const page = await opened({ "POST /api/scenes": () => replied(201, { scene: fromTheApi.scenes[2] }) });
  await page.click("scenes-new");
  assert.equal(page.byId("scene-sheet").open, true);
  assert.equal(page.text("scene-sheet-title"), "New scene");
  const picks = page.byId("scene-lights").querySelectorAll("select");
  assert.deepEqual(picks.map((/** @type {any} */ one) => [one.getAttribute("aria-label"), one.querySelectorAll("option").map((/** @type {any} */ each) => each.textContent)]), [
    ["Big light in this scene", ["Leave alone", "Off", "As it is now: On, 80%, warm"]],
    ["Desk in this scene", ["Leave alone", "Off"]],
    ["Strip in this scene", ["Leave alone", "Off", "As it is now: Off"]],
  ]);
  page.byId("scene-form").requestSubmit();
  await page.settle();
  assert.equal(page.text("scene-form-status"), "Give it a name of one to three words, letters and numbers only.");
  page.byId("scene-name").value = "Late Film";
  page.byId("scene-form").requestSubmit();
  await page.settle();
  assert.equal(page.text("scene-form-status"), "Pick at least one thing for it to set.");
  picks[0].value = "now";
  picks[0].dispatchEvent(pageEvent("change"));
  picks[1].value = "off";
  picks[1].dispatchEvent(pageEvent("change"));
  page.byId("scene-tv").value = "bedroom:on";
  page.byId("scene-music").value = "play";
  page.byId("scene-link").value = "not a link";
  page.byId("scene-form").requestSubmit();
  await page.settle();
  assert.match(page.text("scene-form-status"), /^Paste a Spotify playlist or album link/);
  page.byId("scene-link").value = "https://open.spotify.com/album/0123456789abcdefghijkl?si=abc";
  page.byId("scene-volume").value = "25";
  page.byId("scene-form").requestSubmit();
  await page.settle();
  assert.deepEqual(sent(page, "POST"), [{ path: "/api/scenes", body: { name: "late film", lights: [{ target: "big-light", on: true, brightness: 80, warmth: 100 }, { target: "desk", on: false }], tv: { id: "bedroom", on: true }, music: { play: "https://open.spotify.com/album/0123456789abcdefghijkl", device: null, volume: 25 } } }]);
  assert.deepEqual([page.byId("scene-sheet").open, page.text("scenes-status")], [false, "Saved."]);
});

test("changing a scene keeps what's saved unless it's changed, a built-in one keeps its name, and removing asks first", async () => {
  const page = await opened({ "PUT /api/scenes/film": { scene: fromTheApi.scenes[1] }, "DELETE /api/scenes/reading": { removed: true, reset: false } });
  const rows = page.byId("scenes-list").children;
  await page.click(rows[1].querySelectorAll("button")[1]);
  assert.deepEqual([page.text("scene-sheet-title"), page.byId("scene-name").disabled, page.byId("scene-name").value, page.byId("scene-tv").value, page.byId("scene-music").value, page.byId("scene-link").value, page.byId("scene-device").value, page.byId("scene-volume").value], ["Change film", true, "film", "bedroom:on", "play", "spotify:playlist:0123456789abcdefghijkl", "Desk speaker", "30"]);
  assert.deepEqual([page.byId("scene-remove").hidden, page.text("scene-remove")], [false, "Put it back as it came"]);
  const desk = page.byId("scene-lights").querySelectorAll("select")[1];
  assert.deepEqual([desk.value, desk.querySelectorAll("option").map((/** @type {any} */ each) => each.textContent)], ["kept", ["Leave alone", "As saved: On, 15%, warm", "Off"]]);
  page.byId("scene-form").requestSubmit();
  await page.settle();
  assert.deepEqual(sent(page, "PUT"), [{ path: "/api/scenes/film", body: { name: "film", lights: [{ target: "desk", on: true, brightness: 15, warmth: 100 }], tv: { id: "bedroom", on: true }, music: { play: "spotify:playlist:0123456789abcdefghijkl", device: "Desk speaker", volume: 30 } } }]);
  await page.click(page.byId("scenes-list").children[0].querySelectorAll("button")[1]);
  assert.equal(page.byId("scene-remove").hidden, true, "a built-in scene that's as it came has nothing to put back");
  assert.deepEqual(page.byId("scene-lights").querySelectorAll("select").map((/** @type {any} */ one) => one.getAttribute("aria-label")).slice(0, 2), ["Ceiling in this scene", "Lamps in this scene"], "a group it names is kept as a row");
  page.byId("scene-sheet").close();
  await page.click(page.byId("scenes-list").children[2].querySelectorAll("button")[1]);
  page.view.confirms = false;
  await page.click("scene-remove");
  assert.deepEqual(sent(page, "DELETE"), [], "No leaves it");
  page.view.confirms = true;
  await page.click("scene-remove");
  assert.deepEqual([sent(page, "DELETE").map((one) => one.path), page.text("scenes-status")], [["/api/scenes/reading"], "Removed."]);
});

test("once a scene's set, the lights above it show how they are now", async () => {
  const page = await opened({ "POST /api/scenes/gaming/set": { scene: "gaming", parts: {}, said: "Gaming: lights set." } });
  const lines = () => page.byId("lights-list").querySelectorAll(".rl-line").map((/** @type {any} */ one) => one.textContent);
  assert.equal(lines()[0], "On, 80%, warm");
  const before = page.replies["/api/lights"];
  page.replies["/api/lights"] = { ...before, lights: before.lights.map((/** @type {any} */ light, /** @type {number} */ at) => (at === 0 ? { ...light, on: false } : light)) };
  await page.click(page.byId("scenes-list").children[0].querySelectorAll("button")[0]);
  assert.deepEqual([page.text("scenes-status"), lines()[0]], ["Gaming: lights set.", "Off"]);
});

test("what you pick for a light while the lights are still being read is kept when they come", async () => {
  const page = await opened({ "PUT /api/scenes/film": { scene: fromTheApi.scenes[1] } });
  const lights = page.replies["/api/lights"];
  /** @type {(value?: unknown) => void} */
  let answer = () => {};
  const waits = new Promise((done) => (answer = done));
  page.replies["/api/lights"] = async () => (await waits, replied(200, lights));
  await page.click(page.byId("scenes-list").children[1].querySelectorAll("button")[1]);
  const first = page.byId("scene-lights").querySelectorAll("select");
  assert.deepEqual(first.map((/** @type {any} */ one) => [one.getAttribute("aria-label"), one.value]), [["Desk in this scene", "kept"]]);
  first[0].value = "off";
  first[0].dispatchEvent(pageEvent("change"));
  answer();
  await page.settle();
  const picks = page.byId("scene-lights").querySelectorAll("select");
  assert.deepEqual(picks.map((/** @type {any} */ one) => [one.getAttribute("aria-label"), one.value]), [["Big light in this scene", "leave"], ["Desk in this scene", "off"], ["Strip in this scene", "leave"]]);
  page.byId("scene-form").requestSubmit();
  await page.settle();
  assert.deepEqual(sent(page, "PUT").map((one) => /** @type {any} */ (one.body).lights), [[{ target: "desk", on: false }]]);
});

test("guest mode, lockdown, a bad reply and no answer each say so", async () => {
  const guest = await opened({ "/api/scenes": { guest: true, scenes: [], most: 12, tvs: [], parts: { lights: true, tv: false, music: false } } });
  assert.deepEqual([guest.shown("scenes-guest"), guest.text("scenes-guest"), guest.shown("scenes-new"), guest.byId("scenes-list").children.length], [true, scenesGuestSays, false, 0]);
  const locked = await opened({ "/api/scenes": () => replied(423, { error: "locked" }) });
  assert.deepEqual([locked.text("scenes-status"), locked.byId("scenes-card").querySelector(".try-again")], [scenesLockedSays, null]);
  locked.replies["/api/scenes"] = fromTheApi;
  await loadScenes();
  assert.deepEqual([locked.text("scenes-status"), locked.byId("scenes-list").children.length > 0], ["", true], "the lockdown line goes when the scenes come back");
  for (const [reply, says] of /** @type {[unknown, string][]} */ ([[{ ...fromTheApi, scenes: [{ id: "x", name: "<b>x</b>" }] }, "Couldn't read the API's reply."], [() => replied(500, { error: "starting" }), "Couldn't load the scenes: starting."], [offline, "Couldn't reach the API."]])) {
    const page = await opened({ "/api/scenes": reply });
    assert.equal(page.text("scenes-load"), says);
    assert.notEqual(page.byId("scenes-card").querySelector(".try-again"), null, says);
  }
});

test("the reply is read strictly, and the words and the captured light are as the hub takes them", () => {
  assert.equal(isScenesReply(fromTheApi), true);
  const scene = fromTheApi.scenes[1];
  for (const bad of [{ ...scene, id: "Film" }, { ...scene, name: "<i>" }, { ...scene, lights: [{ target: "desk", on: "yes" }] }, { ...scene, lights: [{ target: "desk", on: true, colour: "beige" }] }, { ...scene, tv: { id: "a b", on: true } }, { ...scene, music: { play: "https://example.com", device: null, volume: null } }, { ...scene, music: { play: null, device: null, volume: 500 } }, { ...scene, builtIn: "yes" }]) assert.equal(isScene(bad), false, JSON.stringify(bad));
  assert.equal(isScenesReply({ ...fromTheApi, tvs: [{ id: "x", name: "<b>" }] }), false);
  assert.equal(isScenesReply({ ...fromTheApi, parts: {} }), false);
  assert.deepEqual([lookWords({ on: false }), lookWords({ on: true }), lookWords({ on: true, brightness: 40, colour: "blue" }), lookWords({ on: true, brightness: 40, warmth: 10 }), lookWords({ on: true, brightness: 40, colour: "other" })], ["Off", "On", "On, 40%, blue", "On, 40%, cool", "On, 40%"]);
  assert.equal(sceneLine({ ...scene, lights: [], tv: { id: "projector", on: false }, music: { play: null, device: null, volume: null } }), "the projector off, music paused");
  const light = { id: "desk", name: "desk", kind: /** @type {const} */ ("bulb"), role: /** @type {const} */ ("lamp"), answering: true, on: true, brightness: 40, warmth: null, colour: "other" };
  assert.deepEqual([capture(light), capture({ ...light, colour: "pink" }), capture({ ...light, colour: null, warmth: 70 }), capture({ ...light, on: false })], [{ target: "desk", on: true, brightness: 40 }, { target: "desk", on: true, brightness: 40, colour: "pink" }, { target: "desk", on: true, brightness: 40, warmth: 70 }, { target: "desk", on: false }]);
  const form = { name: "quiet", lights: [], tv: "", music: "pause", link: "", device: " Desk speaker ", volume: "" };
  assert.deepEqual(sceneAsk(form), { name: "quiet", lights: [], tv: null, music: { play: null, device: "Desk speaker", volume: null } });
  assert.equal(sceneAsk({ ...form, volume: "101" }), "The volume is a number from 0 to 100, or leave it empty.");
  assert.deepEqual(sceneAsk({ ...form, music: "", tv: "spare-room:off" }), { name: "quiet", lights: [], tv: { id: "spare-room", on: false }, music: null });
});
