// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { isLight, isLightsReply, lampSilentSays, lightLine, notAnsweringSays, setLine, stripSilentSays, waitingLine } from "./room-lights.js";
import { pageOf } from "./sections.js";

const fromTheApi = {
  lights: [
    { id: "big-light", name: "big light", kind: "bulb", role: "ceiling", answering: true, on: true, brightness: 80, warmth: 100, colour: null },
    { id: "desk", name: "desk", kind: "bulb", role: "lamp", answering: false, on: null, brightness: null, warmth: null, colour: null },
    { id: "strip", name: "strip", kind: "strip", role: "strip", answering: true, on: false, brightness: 50, warmth: null, colour: "blue" },
  ],
  groups: ["all", "lamps", "strips", "ceiling"],
  colours: ["red", "orange", "yellow", "green", "mint", "blue", "purple", "pink"],
};

/**
 * @param {Awaited<ReturnType<typeof openPage>>} page
 * @returns {string[]}
 */
function sent(page) {
  return page.asks.filter((one) => one.method === "POST" && one.path === "/api/lights/set").map((one) => (typeof one.body === "string" ? one.body : JSON.stringify(one.body)));
}

test("My room is a page under More's things with the Lights card, and the card is there only while the lights are on", async () => {
  assert.deepEqual([pageOf("room")?.place, pageOf("room")?.name, pageOf("room")?.views[0].cards[0]], ["things", "My room", "lights-card"]);
  const off = await openPage({ features: featuresOf("few"), replies: pageReplies() });
  await off.open("room");
  assert.deepEqual([off.shown("page-room"), off.shown("lights-card"), off.asked("/api/lights")], [true, false, 0], "My room is always there for its walk-throughs; the Lights card is not");
  const page = await openPage({ features: { lights: true }, replies: pageReplies() });
  await page.open("room");
  assert.deepEqual([page.shown("page-room"), page.shown("lights-card"), page.asked("/api/lights")], [true, true, 1]);
});

test("each light has its name, its state, on or off, a brightness slider, warm, cool and the palette; one that isn't answering says so and offers only on", async () => {
  const page = await openPage({ features: { lights: true }, replies: pageReplies() });
  await page.open("room");
  const rows = page.byId("lights-list").children;
  assert.deepEqual(rows.map((/** @type {any} */ row) => [row.querySelector(".rl-name").textContent, row.querySelector(".rl-line").textContent]), [["Big light", "On, 80%, warm"], ["Desk", notAnsweringSays], ["Strip", "Off"]]);
  assert.deepEqual(rows.map((/** @type {any} */ row) => row.querySelectorAll("button").map((/** @type {any} */ one) => one.getAttribute("aria-label"))), [
    ["Turn Big light off", "Make Big light warm", "Make Big light cool", ...fromTheApi.colours.map((colour) => `Make Big light ${colour}`)],
    ["Turn Desk on"],
    ["Turn Strip on", "Make Strip warm", "Make Strip cool", ...fromTheApi.colours.map((colour) => `Make Strip ${colour}`)],
  ]);
  assert.deepEqual(rows.map((/** @type {any} */ row) => row.querySelectorAll("input").map((/** @type {any} */ one) => [one.type, one.min, one.max, one.value])), [[["range", "1", "100", "80"]], [], [["range", "1", "100", "50"]]]);
  assert.deepEqual([page.shown("lights-empty"), page.shown("lights-all")], [false, true]);
});

test("a tap sends one small ask and reads the lights again; a light that didn't answer is said plainly", async () => {
  const page = await openPage({ features: { lights: true }, replies: { ...pageReplies(), "POST /api/lights/set": { changed: ["big light"], silent: [] } } });
  await page.open("room");
  const first = page.byId("lights-list").children[0];
  await page.click(first.querySelectorAll("button")[0]);
  await page.click(page.byId("lights-list").children[0].querySelectorAll("button")[1]);
  await page.click(page.byId("lights-list").children[0].querySelectorAll("button")[5]);
  assert.deepEqual(sent(page), ['{"target":"big-light","on":false}', '{"target":"big-light","warmth":100}', '{"target":"big-light","colour":"yellow"}']);
  assert.equal(page.asked("/api/lights"), 4);
  assert.equal(page.text("lights-status"), "Done.");
  page.replies["POST /api/lights/set"] = { changed: ["big light", "strip"], silent: ["desk"] };
  await page.click("lights-all-off");
  assert.equal(sent(page).at(-1), '{"target":"all","on":false}');
  assert.equal(page.text("lights-status"), "Done. One light isn't answering. Is the wall switch on?");
  page.replies["POST /api/lights/set"] = () => replied(404, { error: "There's no light or group of lights called that" });
  await page.click("lights-all-on");
  assert.equal(page.text("lights-status"), "Couldn't set it: There's no light or group of lights called that.");
  page.replies["POST /api/lights/set"] = offline;
  await page.click("lights-all-on");
  assert.equal(page.text("lights-status"), "Couldn't reach the API.");
});

test("with no lights set up the card says so and names the settings it's waiting for", async () => {
  const page = await openPage({ features: { lights: true }, replies: { ...pageReplies(), "/api/lights": { lights: [], groups: [], colours: fromTheApi.colours, waiting: ["LIGHTS_BULBS", "WLED"] } } });
  await page.open("room");
  assert.deepEqual([page.shown("lights-empty"), page.shown("lights-all"), page.byId("lights-list").children.length], [true, false, 0]);
  assert.equal(page.text("lights-empty"), "No lights are set up yet. Waiting for LIGHTS_BULBS, or WLED for a light strip. Off until it has its line in api/.env on the server.");
});

test("a reply the card can't read, a refusal and no answer each say so, with Try again", async () => {
  for (const [reply, says] of /** @type {[unknown, string][]} */ ([[{ lights: [{ id: "x", name: "<b>x</b>" }], groups: [], colours: [] }, "Couldn't read the API's reply."], [() => replied(500, { error: "starting" }), "Couldn't load the lights: starting."], [offline, "Couldn't reach the API."]])) {
    const page = await openPage({ features: { lights: true }, replies: { ...pageReplies(), "/api/lights": reply } });
    await page.open("room");
    assert.equal(page.text("lights-load"), says);
    assert.notEqual(page.byId("lights-card").querySelector(".try-again"), null, says);
  }
});

test("the room box's lamp is a light with one colour: its name, on or off and a brightness slider, with no warm, cool or palette, and its own words when it isn't answering", async () => {
  const lamp = { id: "wooden-lamp", name: "wooden lamp", kind: "lamp", role: "lamp", answering: true, on: true, brightness: 40, warmth: null, colour: null };
  assert.equal(isLight(lamp), true);
  assert.equal(isLightsReply({ ...fromTheApi, lights: [lamp], groups: ["all", "lamps"] }), true);
  assert.equal(lightLine(lamp), "On, 40%");
  assert.equal(lightLine({ ...lamp, on: false }), "Off");
  assert.equal(lightLine({ ...lamp, answering: false, on: null, brightness: null }), lampSilentSays);
  assert.match(lampSilentSays, /room box is plugged in/);
  const page = await openPage({ features: { lights: true }, replies: { ...pageReplies(), "/api/lights": { ...fromTheApi, lights: [lamp, { ...lamp, id: "other-lamp", name: "other lamp", answering: false, on: null, brightness: null }], groups: ["all", "lamps"] } } });
  await page.open("room");
  const rows = page.byId("lights-list").children;
  assert.deepEqual(rows.map((/** @type {any} */ row) => row.querySelectorAll("button").map((/** @type {any} */ one) => one.getAttribute("aria-label"))), [["Turn Wooden lamp off"], ["Turn Other lamp on"]]);
  assert.deepEqual(rows.map((/** @type {any} */ row) => row.querySelectorAll("input").map((/** @type {any} */ one) => [one.type, one.value])), [[["range", "40"]], []]);
  assert.equal(rows[1].querySelector(".rl-line").textContent, lampSilentSays);
  assert.equal(waitingLine(["LIGHTS_BULBS", "WLED", "PICO_GADGETS"]), "Waiting for LIGHTS_BULBS, or WLED for a light strip or PICO_GADGETS for the room box's lamp. Off until it has its line in api/.env on the server.");
  assert.equal(waitingLine(["LIGHTS_BULBS", "WLED"]), "Waiting for LIGHTS_BULBS, or WLED for a light strip. Off until it has its line in api/.env on the server.");
});

test("the reply is read strictly", () => {
  assert.equal(isLightsReply(fromTheApi), true);
  const light = fromTheApi.lights[0];
  for (const bad of [{ ...light, id: "Big Light" }, { ...light, name: "big<light" }, { ...light, kind: "plug" }, { ...light, role: "floor" }, { ...light, brightness: 0 }, { ...light, brightness: 101 }, { ...light, warmth: 101 }, { ...light, colour: "beige" }, { ...light, answering: "yes" }, { ...light, answering: false }, { ...light, on: null }]) assert.equal(isLight(bad), false, JSON.stringify(bad));
  assert.equal(isLightsReply({ ...fromTheApi, lights: [light, light] }), false, "an id twice");
  assert.equal(isLightsReply({ ...fromTheApi, groups: ["garden"] }), false);
  assert.equal(isLightsReply({ ...fromTheApi, colours: ["beige"] }), false);
  assert.equal(isLightsReply({ ...fromTheApi, waiting: ["rm -rf"] }), false);
  assert.equal(isLightsReply({ ...fromTheApi, lights: Array.from({ length: 21 }, (_, i) => ({ ...light, id: `l${i}` })) }), false);
});

test("the words for a light, a set and what it's waiting for", () => {
  const light = fromTheApi.lights[0];
  assert.deepEqual([lightLine({ ...light, on: false }), lightLine({ ...light, warmth: 0 }), lightLine({ ...light, warmth: 50 }), lightLine({ ...light, warmth: null, colour: "other" }), lightLine({ ...light, warmth: null, colour: "pink" }), lightLine({ ...fromTheApi.lights[1], kind: "strip" })], ["Off", "On, 80%, cool", "On, 80%, white", "On, 80%, its own colour", "On, 80%, pink", stripSilentSays]);
  assert.deepEqual([setLine({ changed: [], silent: [] }), setLine({ changed: ["a"], silent: [] }), setLine({ changed: [], silent: ["a", "b"] })], ["Nothing changed.", "Done.", "2 lights aren't answering. Is the wall switch on?"]);
  assert.deepEqual([waitingLine([]), waitingLine(["LIGHTS_BULBS"])], ["", "Waiting for LIGHTS_BULBS. Off until it has its line in api/.env on the server."]);
});
