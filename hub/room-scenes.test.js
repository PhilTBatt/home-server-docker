// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pageReplies } from "./page-replies.js";
import { pageEvent } from "./page-dom.js";
import { offline, openPage, replied } from "./page-rig.js";
import { capture, damagedWords, isSameScene, isScene, isScenesReply, loadScenes, lookWords, nameSays, noLightsSays, openAgainSays, sceneAsk, sceneLine, scenesGuestSays, scenesLockedSays, sinceSays, unsavedSays } from "./room-scenes.js";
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

test("the Scenes card is on House, there with the scenes, hidden with guests here, and its sheet is one the app knows", () => {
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
  assert.equal(page.byId("scenes-new").parentElement, page.byId("scenes-heading").parentElement, "New scene sits on the heading's line");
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
  assert.equal(page.text("scene-name-note"), "Give it a name of one to three words, letters and numbers only.");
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

const neverAnswers = (/** @type {unknown} */ _ask, /** @type {AbortSignal | null | undefined} */ signal) => new Promise((_done, refuse) => signal?.addEventListener("abort", () => refuse(signal.reason)));

const lit = { lights: [{ id: "desk", name: "desk", kind: "bulb", role: "lamp", answering: true, on: true, brightness: 60, warmth: 80, colour: null }], groups: ["all", "lamps"], colours: ["red"] };

/** @param {Awaited<ReturnType<typeof openPage>>} page */
const choose = (page, /** @type {string} */ value) => {
  const pick = page.byId("scene-lights").querySelector("select");
  pick.value = value;
  pick.dispatchEvent(pageEvent("change"));
};

test("a scene half made is still there after back, closing the sheet, or the login running out, light picks and all, and says it isn't saved", async () => {
  const page = await opened({ "/api/scenes": fromTheApi, "/api/lights": lit, "POST /api/scenes": () => replied(401, { error: "log in" }) });
  const half = () => [page.byId("scene-name").value, page.byId("scene-lights").querySelector("select").value, page.byId("scene-music").value, page.byId("scene-volume").value, page.text("scene-form-status")];
  await page.click("scenes-new");
  page.byId("scene-name").value = "late night";
  choose(page, "now");
  page.byId("scene-music").value = "pause";
  page.byId("scene-volume").value = "20";
  await page.back();
  assert.equal(page.byId("scene-sheet").open, false);
  await page.click("scenes-new");
  assert.deepEqual(half(), ["late night", "picked", "pause", "20", unsavedSays]);
  assert.match(page.byId("scene-lights").textContent, /As you picked: On, 60%, warm/);
  page.byId("scene-form").dispatchEvent(pageEvent("submit"));
  await page.pass(10);
  assert.deepEqual([page.shown("login-view"), page.byId("scene-sheet").open], [true, false]);
  page.replies["POST /api/auth/login"] = { ok: true };
  page.replies["POST /api/scenes"] = () => replied(201, { scene: {} });
  page.byId("token").value = "made-up";
  page.byId("login-form").dispatchEvent(pageEvent("submit"));
  await page.pass(1_000);
  if (!page.shown("scenes-card")) await page.open("room");
  await page.click("scenes-new");
  assert.deepEqual(half(), ["late night", "picked", "pause", "20", unsavedSays]);
  page.byId("scene-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual(sent(page, "POST").at(-1)?.body, { name: "late night", lights: [{ target: "desk", on: true, brightness: 60, warmth: 80 }], tv: null, music: { play: null, device: null, volume: 20 } });
  await page.click("scenes-new");
  assert.deepEqual([page.byId("scene-name").value, page.text("scene-form-status")], ["", ""], "once it's saved a new one starts empty");
  await page.back();
  await page.click(page.byId("scenes-list").children[2].children[1]);
  assert.deepEqual([page.byId("scene-name").value, page.text("scene-form-status")], ["reading", ""], "each scene has its own");
});

test("a save whose answer was lost is looked for in the list, so it's said to be saved when it was, and never saved twice", async () => {
  const made = { id: "late-night", name: "late night", builtIn: false, changed: false, lights: [], tv: { id: "bedroom", on: false }, music: null };
  const page = await opened({ "/api/scenes": fromTheApi, "/api/lights": lit, "POST /api/scenes": offline });
  const save = async () => {
    page.byId("scene-form").dispatchEvent(pageEvent("submit"));
    await page.settle();
  };
  await page.click("scenes-new");
  page.byId("scene-name").value = "late night";
  page.byId("scene-tv").value = "bedroom:off";
  await save();
  assert.deepEqual([page.byId("scene-sheet").open, page.text("scene-form-status")], [true, "Couldn't reach the API, so it may not be saved."]);
  page.replies["/api/scenes"] = { ...fromTheApi, scenes: [...fromTheApi.scenes, made] };
  page.replies["POST /api/scenes"] = () => replied(409, { error: "There's already a scene with that name" });
  await save();
  assert.deepEqual([page.byId("scene-sheet").open, page.text("scenes-status")], [false, "Saved."]);
  const music = { name: "x", lights: [{ target: "a", on: true, warmth: 5 }, { target: "b", on: false }], tv: null, music: { play: "https://open.spotify.com/playlist/0123456789abcdefghijkl", device: null, volume: null } };
  const kept = { ...music, id: "x", builtIn: false, changed: false, lights: [...music.lights].reverse(), music: { ...music.music, play: "spotify:playlist:0123456789abcdefghijkl" } };
  assert.equal(isSameScene(kept, music), true);
  assert.equal(isSameScene({ ...kept, lights: [] }, music), false);
});

test("a second tap on a scene while it's being set sends nothing more, and one the hub never answers can be tried again", async () => {
  const page = await opened({ "/api/scenes": fromTheApi, "/api/lights": lit, "POST /api/scenes/gaming/set": neverAnswers, "POST /api/scenes/film/set": { scene: "film", parts: {}, said: "Film: lights set." } });
  const scene = (/** @type {number} */ at) => page.byId("scenes-list").children[at].children[0];
  scene(0).click();
  scene(0).click();
  await page.settle();
  assert.deepEqual([sent(page, "POST").length, page.text("scenes-status")], [1, "Setting gaming..."]);
  await page.pass(31_000, 1_000);
  assert.equal(page.text("scenes-status"), "The hub took too long to answer. Look at the room before you try again.");
  scene(0).click();
  scene(1).click();
  await page.settle();
  assert.deepEqual([sent(page, "POST").length, page.text("scenes-status")], [3, "Film: lights set."]);
  await page.pass(31_000, 1_000);
  assert.doesNotMatch(page.text("scenes-status"), /too long/, "the older one has nothing left to say");
});

test("guests never see which scene was set last", async () => {
  const page = await opened({ "/api/scenes": fromTheApi, "/api/lights": lit, "POST /api/scenes/reading/set": { scene: "reading", parts: {}, said: "Reading: lights set." } });
  await page.click(page.byId("scenes-list").children[2].children[0]);
  assert.equal(page.text("scenes-status"), "Reading: lights set.");
  page.replies["/api/scenes"] = { guest: true, scenes: [], most: 12, tvs: [], parts: { lights: true, tv: false, music: false } };
  await page.pass(31_000, 1_000);
  assert.deepEqual([page.text("scenes-guest"), page.text("scenes-status")], [scenesGuestSays, ""]);
  /** @type {(reply: unknown) => void} */
  let answer = () => {};
  const slow = await openPage({ features: { lights: true, scenes: true, modes: true }, replies: { ...pageReplies(), "/api/scenes": fromTheApi, "/api/lights": lit, "POST /api/scenes/reading/set": () => new Promise((done) => (answer = done)) } });
  await slow.open("room");
  await slow.click(slow.byId("scenes-list").children[2].children[0]);
  slow.replies["/api/scenes"] = page.replies["/api/scenes"];
  slow.replies["/api/mode"] = { ...pageReplies()["/api/mode"], mode: "guest" };
  await slow.pass(12_000, 1_000);
  assert.equal(slow.shown("scenes-guest"), true);
  answer({ scene: "reading", parts: {}, said: "Reading: lights set." });
  await slow.settle();
  assert.deepEqual([slow.text("scenes-guest"), slow.text("scenes-status")], [scenesGuestSays, ""], "nor one that was still being set as they came");
});

test("a scene that couldn't be saved isn't named or spoken of once guests are here", async () => {
  /** @type {(reply: Response) => void} */
  let answer = () => {};
  const page = await opened({ "/api/scenes": fromTheApi, "/api/lights": lit, "PUT /api/scenes/reading": () => new Promise((done) => (answer = done)) });
  await page.click(page.byId("scenes-list").children[2].children[1]);
  page.byId("scene-volume").value = "20";
  page.byId("scene-music").value = "pause";
  page.byId("scene-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  page.replies["/api/scenes"] = { guest: true, scenes: [], most: 12, tvs: [], parts: { lights: true, tv: false, music: false } };
  await page.back();
  await page.pass(31_000, 1_000);
  assert.equal(page.text("scenes-guest"), scenesGuestSays);
  page.replies["/api/scenes"] = offline;
  answer(replied(409, { error: "guests are here" }));
  await page.settle();
  assert.equal(page.text("scenes-status"), "");
});

test("a device's name the hub can't keep is said before it's sent, and a scene's name has room round it", () => {
  const form = { name: "x", lights: [], tv: "", music: "pause", link: "", device: "Kitchen (speaker)", volume: "" };
  assert.match(String(sceneAsk(form)), /^The device's name can only have letters, numbers/);
  assert.equal(typeof sceneAsk({ ...form, device: "The desk’s_2.0-b" }), "object");
  assert.match(readFileSync(new URL("./style.css", import.meta.url), "utf8"), /\.rs-set \{[^}]*padding: 8px 1rem;/);
});

test("a damaged file is said to be damaged beside the built-in scenes, so his own never look forgotten", async () => {
  const good = pageReplies()["/api/scenes"];
  const page = await opened({ "/api/scenes": { ...good, damaged: true } });
  assert.deepEqual([page.text("scenes-load"), page.byId("scenes-list").children.length > 0], [damagedWords, true]);
  page.replies["/api/scenes"] = good;
  await page.pass(61_000, 1_000);
  assert.equal(page.text("scenes-load"), "");
});

test("a scene that's slow to save never shuts over what's been put in since, and one that fails after the sheet's shut says so on the card", async () => {
  /** @type {((reply: Response) => void)[]} */
  const answers = [];
  const page = await opened({ "/api/scenes": fromTheApi, "/api/lights": lit, "POST /api/scenes": () => new Promise((done) => answers.push(done)) });
  const save = async () => {
    page.byId("scene-form").dispatchEvent(pageEvent("submit"));
    await page.settle();
  };
  await page.click("scenes-new");
  page.byId("scene-name").value = "late night";
  page.byId("scene-tv").value = "bedroom:off";
  await save();
  page.byId("scene-name").value = "early start";
  answers[0](replied(201, { scene: {} }));
  await page.settle();
  assert.deepEqual([page.byId("scene-sheet").open, page.byId("scene-name").value, page.text("scene-form-status")], [true, "early start", sinceSays]);
  await save();
  await page.back();
  await page.click("scenes-new");
  page.byId("scene-name").value = "sunday";
  await page.back();
  answers[1](replied(201, { scene: {} }));
  await page.settle();
  await page.click("scenes-new");
  assert.deepEqual([page.byId("scene-name").value, page.text("scene-form-status")], ["sunday", unsavedSays], "the older save takes nothing newer with it");
  await save();
  await page.back();
  answers[2](replied(400, { error: "no room" }));
  await page.settle();
  assert.equal(page.text("scenes-status"), `Couldn't save it: no room. ${openAgainSays}`);
  await page.click("scenes-new");
  await save();
  await page.back();
  answers[3](replied(201, { scene: {} }));
  await page.settle();
  await page.click("scenes-new");
  assert.deepEqual([page.byId("scene-name").value, page.text("scene-form-status")], ["", ""], "one saved after the sheet's shut isn't half made");
});

test("a scene opened and shut with nothing changed isn't said to be unsaved, whatever order its lights are in", async () => {
  const two = { ...lit, lights: [lit.lights[0], { ...lit.lights[0], id: "strip", name: "strip", kind: "strip" }] };
  const scene = { ...fromTheApi.scenes[2], lights: [{ target: "strip", on: false }, { target: "desk", on: true, brightness: 60, warmth: 80 }] };
  const page = await opened({ "/api/scenes": { ...fromTheApi, scenes: [scene] }, "/api/lights": two });
  const change = () => page.byId("scenes-list").children[0].children[1];
  await page.click(change());
  await page.back();
  await page.click(change());
  assert.equal(page.text("scene-form-status"), "");
});

test("a scene half made for a TV that isn't set up any more still has it, and says that it isn't", async () => {
  const page = await opened({ "/api/scenes": fromTheApi, "/api/lights": lit });
  await page.click("scenes-new");
  page.byId("scene-name").value = "late night";
  page.byId("scene-tv").value = "bedroom:off";
  await page.back();
  page.replies["/api/scenes"] = { ...fromTheApi, tvs: [] };
  await page.pass(61_000, 1_000);
  await page.click("scenes-new");
  assert.equal(page.byId("scene-tv").value, "bedroom:off");
  assert.match(page.byId("scene-tv").querySelectorAll("option").at(-1).textContent, /not set up now/);
});

test("a light picked for a scene half made can be left alone and picked again, shows though the lights can't be read, and one that's as it was saved says so", async () => {
  const page = await opened({ "/api/scenes": fromTheApi, "/api/lights": lit, "POST /api/scenes": () => replied(201, { scene: {} }) });
  const pick = () => page.byId("scene-lights").querySelector("select");
  await page.click("scenes-new");
  page.byId("scene-name").value = "late night";
  choose(page, "now");
  await page.back();
  page.replies["/api/lights"] = offline;
  await page.click("scenes-new");
  assert.deepEqual([pick()?.value, page.text("scene-lights-note")], ["picked", noLightsSays]);
  choose(page, "leave");
  choose(page, "picked");
  page.byId("scene-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual(/** @type {any} */ (sent(page, "POST").at(-1)?.body).lights, [{ target: "desk", on: true, brightness: 60, warmth: 80 }]);
  const change = () => page.byId("scenes-list").children[2].children[1];
  await page.click(change());
  page.byId("scene-name").value = "reading time";
  await page.back();
  await page.click(change());
  assert.deepEqual([page.byId("scene-name").value, pick().value], ["reading time", "kept"]);
});

test("a scene whose answer was lost is said to be saved at once when the list has it, one the hub refused never is, and a removal that's never answered ends", async () => {
  const page = await opened({ "/api/scenes": fromTheApi, "/api/lights": lit, "PUT /api/scenes/reading": offline, "DELETE /api/scenes/reading": neverAnswers });
  const change = () => page.byId("scenes-list").children[2].children[1];
  const save = async () => {
    page.byId("scene-form").dispatchEvent(pageEvent("submit"));
    await page.settle();
  };
  await page.click(change());
  await save();
  assert.deepEqual([page.byId("scene-sheet").open, page.text("scenes-status")], [false, "Saved."]);
  page.replies["PUT /api/scenes/reading"] = () => replied(423, { error: "locked" });
  await page.click(change());
  await save();
  assert.deepEqual([page.byId("scene-sheet").open, page.text("scene-form-status")], [true, "Couldn't save it: locked."]);
  await page.click("scene-remove");
  await page.pass(16_000, 1_000);
  assert.equal(page.text("scene-form-status"), "Couldn't reach the API.");
});

test("guests coming just after a scene's set take what was said with them", async () => {
  const page = await openPage({ features: { lights: true, scenes: true, modes: true }, replies: { ...pageReplies(), "/api/scenes": fromTheApi, "/api/lights": lit, "POST /api/scenes/reading/set": { scene: "reading", parts: {}, said: "Reading: lights set." } } });
  await page.open("room");
  await page.pass(8_000, 1_000);
  await page.click(page.byId("scenes-list").children[2].children[0]);
  assert.equal(page.text("scenes-status"), "Reading: lights set.");
  page.replies["/api/scenes"] = { guest: true, scenes: [], most: 12, tvs: [], parts: { lights: true, tv: false, music: false } };
  page.replies["/api/mode"] = { ...pageReplies()["/api/mode"], mode: "guest" };
  await page.pass(4_000, 500);
  assert.deepEqual([page.shown("scenes-guest"), page.text("scenes-status")], [true, ""]);
});

test("each music box shows only when a scene uses it, and a missing name takes him to its box", async () => {
  const page = await opened();
  await page.click("scenes-new");
  const music = page.byId("scene-music");
  const pick = (/** @type {string} */ value) => {
    music.value = value;
    music.dispatchEvent(pageEvent("change"));
  };
  const boxes = () => ["scene-link", "scene-device", "scene-volume", "scene-music-note"].map((id) => page.shown(id));
  assert.deepEqual(boxes(), [false, false, false, false]);
  pick("play");
  assert.deepEqual(boxes(), [true, true, true, true]);
  pick("pause");
  assert.deepEqual(boxes(), [false, true, true, true], "a pause can name its device and volume too");
  let seen = 0;
  page.byId("scene-name").scrollIntoView = () => {
    seen += 1;
  };
  page.byId("scene-form").requestSubmit();
  await page.settle();
  assert.deepEqual([page.text("scene-name-note"), page.text("scene-form-status"), page.page.activeElement === page.byId("scene-name"), seen], [nameSays, "", true, 1], "the words are by the box, as a sheet scrolls to its own line at the end");
  pick("play");
  page.byId("scene-sheet").close();
  await page.settle();
  await page.click("scenes-new");
  assert.deepEqual(boxes(), [true, true, true, true], "a half-made one comes back as it was");
  page.byId("scene-sheet").close();
  await page.settle();
  await page.click(page.byId("scenes-list").children[0].querySelectorAll("button")[1]);
  assert.deepEqual(boxes(), [false, false, false, false]);
  page.byId("scene-sheet").close();
  await page.settle();
  await page.click(page.byId("scenes-list").children[1].querySelectorAll("button")[1]);
  assert.deepEqual(boxes(), [true, true, true, true], "one with music opens with them there");
});
