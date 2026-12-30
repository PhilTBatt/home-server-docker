// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
import { automationLine, boardAsk, guestSays, isAutomation, heardLine, isBoard, isSensorsReply, neverHeardSays, readingsLine, secretsLines, sensorWhen, serverName, trendPoints, whereLine } from "./room-sensors.js";
import { guestCards, pageOf, sheets } from "./sections.js";

const fromTheApi = {
  boards: [
    { id: "room", name: "My room", role: "room", heardAt: "2026-12-14T08:59:30.000Z", quiet: false, temp: 21.5, humidity: 48.2, light: 310, pressure: 1012.6, motion: { now: false, lastAt: "2026-12-14T08:41:00.000Z" }, open: null, trend: [{ at: "2026-12-14T08:00:00.000Z", temp: 20, humidity: 50, pressure: 1012 }, { at: "2026-12-14T08:15:00.000Z", temp: 21, humidity: 49, pressure: 1012.2 }, { at: "2026-12-14T08:30:00.000Z", temp: 22, humidity: 48, pressure: 1012.5 }] },
    { id: "room-window", name: "Window", role: "window", heardAt: "2026-12-13T21:05:00.000Z", quiet: true, temp: null, humidity: null, light: null, pressure: null, motion: null, open: { now: true, since: "2026-12-13T20:50:00.000Z" }, trend: [] },
    { id: "filament-box", name: "Filament box", role: "filament", heardAt: null, quiet: true, temp: null, humidity: null, light: null, pressure: null, motion: null, open: null, trend: [] },
  ],
  roles: ["room", "door", "window", "filament", "other"],
  most: 16,
  quietAfterMinutes: 5,
  automations: [
    { id: "wall", name: "Movement wakes the wall", on: true, setting: "SENSORS_WAKE_WALL", detail: "The wall rests once the room has been still for 20 minutes" },
    { id: "doorLights", name: "The door lights the room after dark", on: false, setting: "SENSORS_DOOR_LIGHTS", detail: "Only when the room's lights are all off, never in bedtime or away mode" },
    { id: "windowPing", name: "A ping when the window's open and it's cold", on: false, setting: "SENSORS_WINDOW_PING", detail: "Open for 10 minutes while it's colder than 8\u00b0C outside, once an opening" },
  ],
};

const token = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNO_-";
const byHand = { "/api/gadgets/pico": () => replied(404, { error: "Pico gadgets are switched off" }) };
const now = Date.parse("2026-12-14T09:00:00.000Z");

test("the phone takes only a sensors reply of the hub's own shape, and names with characters nobody can see are refused", () => {
  assert.equal(isSensorsReply(fromTheApi), true);
  assert.equal(isSensorsReply({ ...fromTheApi, boards: [], guest: true }), true);
  const [room] = fromTheApi.boards;
  for (const odd of [null, [], {}, { ...fromTheApi, boards: "none" }, { ...fromTheApi, boards: [room, room] }, { ...fromTheApi, guest: false }, { ...fromTheApi, boards: Array.from({ length: 17 }, (_, i) => ({ ...room, id: `b${i}` })) }]) assert.equal(isSensorsReply(odd), false, JSON.stringify(odd)?.slice(0, 60));
  for (const bad of [{ ...room, token: "x" }, { ...room, id: "Room" }, { ...room, name: "a\u202eb" }, { ...room, name: "" }, { ...room, name: "n".repeat(41) }, { ...room, role: "garage" }, { ...room, temp: 99 }, { ...room, humidity: "48" }, { ...room, light: -1 }, { ...room, pressure: 200 }, { ...room, pressure: undefined }, { ...room, heardAt: "today" }, { ...room, motion: { now: "yes", lastAt: null } }, { ...room, open: { now: true, since: "noon" } }, { ...room, trend: [{ at: "x", temp: 1, humidity: 1 }] }, { ...room, quiet: 0 }]) assert.equal(isBoard(bad), false, JSON.stringify(bad).slice(0, 80));
});

test("a board's line is what it last said in plain words, with when it was heard, and a quiet one says since when", () => {
  const [room, windowBoard, box] = fromTheApi.boards;
  assert.equal(readingsLine(room, now), "21.5\u00b0C \u00b7 48% humidity \u00b7 1013 hPa \u00b7 310 lux \u00b7 last moved 08:41");
  assert.equal(heardLine(room, now), "Heard 08:59");
  assert.equal(readingsLine({ ...windowBoard, quiet: false }, now), "Open since 13 Dec, 20:50");
  assert.equal(readingsLine(windowBoard, now), "", "a silent board is shown as silent, never as its last value");
  assert.equal(heardLine(windowBoard, now), "Not heard from since 13 Dec, 21:05. It shows no reading until it is.");
  assert.deepEqual([readingsLine(box, now), heardLine(box, now)], ["", neverHeardSays]);
  assert.equal(readingsLine({ ...room, motion: { now: true, lastAt: room.heardAt } }, now).endsWith("movement now"), true);
  assert.equal(sensorWhen("2026-12-14T08:41:00.000Z", now), "08:41");
  assert.equal(trendPoints(room.trend), "0.0,22.0 50.0,12.0 100.0,2.0");
  assert.equal(trendPoints(room.trend.slice(0, 1)), "");
  assert.equal(secretsLines(null, token), `HUB = "hub.home"\nTOKEN = "${token}"`);
  assert.equal(secretsLines("my-server", token), `HUB = "hub.home"\nSERVER = "my-server"\nTOKEN = "${token}"`);
  assert.deepEqual(boardAsk(" Room-Door ", "  The   door ", "door"), { id: "room-door", name: "The door", role: "door" });
  for (const [id, name, role] of [["", "x", "room"], ["room box", "x", "room"], ["r".repeat(25), "x", "room"], ["room", " ", "room"], ["room", "n".repeat(41), "room"], ["room", "x", "garage"]]) assert.equal(typeof boardAsk(id, name, role), "string", `${id}|${name}|${role}`);
});

test("the Sensors card is on House only while the sensors are on, with each board's name, readings, when it was heard and a small trend", async () => {
  assert.deepEqual(pageOf("room")?.views.find((view) => view.id === "sensors")?.cards, ["sensors-card"]);
  const off = await openPage({ features: { lights: true }, replies: pageReplies() });
  await off.open("room");
  assert.deepEqual([off.shown("sensors-card"), off.asked("/api/sensors")], [false, 0]);
  const page = await openPage({ features: { sensors: true }, replies: pageReplies() });
  await page.open("room/sensors");
  assert.deepEqual([page.shown("page-room"), page.shown("sensors-card"), page.shown("lights-card"), page.asked("/api/sensors")], [true, true, false, 1]);
  const rows = page.byId("sensors-list").children;
  assert.deepEqual(rows.map((/** @type {any} */ row) => row.querySelector(".rl-name").textContent), ["My room", "Window", "Filament box"]);
  assert.match(rows[0].querySelector(".rs-readings").textContent, /^21\.5\u00b0C \u00b7 48% humidity \u00b7 1013 hPa \u00b7 310 lux \u00b7 last moved /);
  assert.match(rows[1].querySelector(".rl-line").textContent, /^Not heard from since /);
  assert.equal(rows[1].querySelector(".rs-readings").textContent, "");
  assert.equal(rows[1].querySelector(".rl-line").classList.contains("rs-quiet"), true);
  assert.equal(rows[2].querySelector(".rl-line").textContent, neverHeardSays);
  assert.deepEqual(rows.map((/** @type {any} */ row) => row.querySelectorAll("polyline").length), [1, 0, 0]);
  assert.deepEqual([page.byId("sensors-card").querySelectorAll("button, dialog").map((/** @type {any} */ one) => one.id), page.shown("sensors-all")], [["sensors-all"], false], "adding, a new token and removing are on the Gadgets page, and only there");
  assert.deepEqual([page.shown("sensors-empty"), page.shown("sensors-guest"), page.byId("sensors-manage").querySelector("a").getAttribute("href")], [false, false, "#gadgets"]);
});

test("fifteen boards show six with See all, a silent one always among them, and it stays open as they're read again", async () => {
  const [room, windowBoard] = fromTheApi.boards;
  const boards = Array.from({ length: 15 }, (_, at) => ({ ...(at === 12 ? windowBoard : room), id: `board-${at}`, name: `Board ${at}` }));
  const page = await openPage({ features: { sensors: true }, replies: { ...pageReplies(), "/api/sensors": { ...fromTheApi, boards } } });
  await page.open("room/sensors");
  const names = () => page.byId("sensors-list").children.map((/** @type {any} */ row) => row.querySelector(".rl-name").textContent);
  assert.deepEqual(names(), ["Board 12", "Board 0", "Board 1", "Board 2", "Board 3", "Board 4"]);
  assert.deepEqual([page.shown("sensors-all"), page.text("sensors-all")], [true, "See all 15"]);
  await page.click("sensors-all");
  assert.deepEqual([names().length, page.text("sensors-all")], [15, "Show fewer"]);
  await page.pass(120_000);
  assert.equal(names().length, 15);
  page.replies["/api/sensors"] = () => replied(423, { error: "The hub is locked down" });
  await page.pass(120_000);
  assert.deepEqual([names().length, page.shown("sensors-all")], [0, false], "a lockdown leaves nothing to open");
});

test("the three things the sensors do by themselves are listed with whether each is on, and the switch to set for one that's off; nothing here flips one", async () => {
  const page = await openPage({ features: { sensors: true }, replies: pageReplies() });
  await page.open("room/sensors");
  assert.equal(page.shown("sensors-rules"), true);
  assert.deepEqual([page.byId("sensors-rules").tagName, page.byId("sensors-rules").open, page.text("sensors-rules-says")], ["DETAILS", false, "1 of 3 on"]);
  const rows = page.byId("sensors-rules-list").children;
  assert.deepEqual(rows.map((/** @type {any} */ row) => row.querySelector(".rl-name").textContent), ["Movement wakes the wall", "The door lights the room after dark", "A ping when the window's open and it's cold"]);
  assert.equal(rows[0].querySelector(".rl-line").textContent, "On. The wall rests once the room has been still for 20 minutes.");
  assert.equal(rows[1].querySelector(".rl-line").textContent, "Off. Only when the room's lights are all off, never in bedtime or away mode. Its switch is SENSORS_DOOR_LIGHTS in api/.env on the server.");
  assert.equal(page.byId("sensors-rules").querySelectorAll("button, input, a").length, 0);
  assert.equal(automationLine(fromTheApi.automations[2]).startsWith("Off. Open for 10 minutes"), true);
  const [rule] = fromTheApi.automations;
  for (const odd of [null, { ...rule, on: "yes" }, { ...rule, setting: "rm -rf" }, { ...rule, name: "a\u202eb" }, { ...rule, detail: "d".repeat(121) }, { ...rule, extra: 1 }, { ...rule, id: "wall rule" }]) assert.equal(isAutomation(odd), false, JSON.stringify(odd)?.slice(0, 60));
  assert.equal(isSensorsReply({ ...fromTheApi, automations: [{ ...rule, on: 1 }] }), false);
  const { automations: _none, ...older } = fromTheApi;
  assert.equal(isSensorsReply(older), true, "a reply without the list is still read");
  const guest = await openPage({ features: { sensors: true }, replies: { ...pageReplies(), "/api/sensors": { ...fromTheApi, boards: [], automations: [], guest: true } } });
  await guest.open("room");
  assert.equal(guest.shown("sensors-rules"), false);
});

test("with no boards it says so and points at the circuit studio's lessons; guests see nothing; a failed read says why and can be tried again", async () => {
  const none = await openPage({ features: { sensors: true }, replies: { ...pageReplies(), "/api/sensors": { ...fromTheApi, boards: [] } } });
  await none.open("room");
  assert.deepEqual([none.shown("sensors-empty"), none.shown("sensors-manage"), none.shown("sensors-guest")], [true, true, false]);
  assert.match(none.byId("sensors-empty").textContent, /No boards yet\./);
  assert.equal(none.byId("sensors-empty").querySelector("a").getAttribute("href"), "#circuits");
  assert.match(none.byId("sensors-empty").textContent, /Lesson 21 in the circuit studio builds the one for your room, and 15 to 17 the filament box, the door and the window\./);
  const guest = await openPage({ features: { sensors: true }, replies: { ...pageReplies(), "/api/sensors": { ...fromTheApi, boards: [], guest: true } } });
  await guest.open("room");
  assert.deepEqual([guest.shown("sensors-guest"), guest.text("sensors-guest"), guest.shown("sensors-empty"), guest.shown("sensors-manage"), guest.byId("sensors-list").children.length], [true, guestSays, false, false, 0]);
  assert.ok(guestCards.includes("sensors-card"));
  const locked = await openPage({ features: { sensors: true }, replies: { ...pageReplies(), "/api/sensors": () => replied(423, { error: "The hub is locked down" }) } });
  await locked.open("room");
  assert.equal(locked.text("sensors-load"), "Couldn't load the sensors: The hub is locked down.");
  const away = await openPage({ features: { sensors: true }, replies: { ...pageReplies(), "/api/sensors": offline } });
  await away.open("room");
  assert.equal(away.text("sensors-load"), "Couldn't reach the API.");
  const odd = await openPage({ features: { sensors: true }, replies: { ...pageReplies(), "/api/sensors": { boards: [{ id: "room", token }] } } });
  await odd.open("room");
  assert.equal(odd.text("sensors-load"), "Couldn't read the API's reply.");
});

test("adding a board shows its token once in the sheet as the two lines for secrets.py, with a copy button, and closing the sheet forgets it", async () => {
  /** @type {string[]} */
  const copied = [];
  const page = await openPage({ features: { sensors: true }, replies: { ...pageReplies(), ...byHand, "/api/sensors": { ...fromTheApi, boards: [] } }, around: { navigator: { vibrate: () => true, clipboard: { writeText: async (/** @type {string} */ text) => void copied.push(text) } } } });
  await page.open("gadgets");
  await page.click("sensors-add");
  assert.ok(sheets.includes("sensors-sheet"));
  assert.deepEqual([page.byId("sensors-sheet").open, page.shown("sensors-form"), page.shown("sensors-token")], [true, true, false]);
  const add = async () => {
    page.byId("sensors-form").requestSubmit();
    await page.settle();
  };
  await add();
  assert.match(page.text("sensors-form-status"), /^The id is 1 to 24/);
  page.byId("sensors-id").value = "Room-Door";
  page.byId("sensors-name").value = " The door ";
  page.byId("sensors-role").value = "door";
  page.replies["POST /api/sensors/boards"] = () => replied(409, { error: "There's already a board with that id" });
  await add();
  assert.equal(page.text("sensors-form-status"), "Couldn't add it: There's already a board with that id.");
  page.replies["POST /api/sensors/boards"] = () => replied(201, { board: { id: "room-door", name: "The door", role: "door" }, token: "<b>not a token</b>" });
  await add();
  assert.equal(page.text("sensors-form-status"), "Couldn't add it: the hub's reply wasn't a token.");
  assert.equal(page.shown("sensors-token"), false);
  page.replies["POST /api/sensors/boards"] = () => replied(201, { board: { id: "room-door", name: "The door", role: "door" }, token });
  await add();
  assert.deepEqual(page.asks.filter((one) => one.method === "POST").map((one) => [one.path, one.body]), Array(3).fill(["/api/sensors/boards", { id: "room-door", name: "The door", role: "door" }]));
  assert.deepEqual([page.byId("sensors-sheet").open, page.shown("sensors-form"), page.shown("sensors-token")], [true, false, true]);
  assert.equal(page.byId("sensors-lines").value, `HUB = "hub.home"\nTOKEN = "${token}"`);
  assert.equal(page.text("sensors-sheet-title"), "The door's token");
  assert.equal(page.text("sensors-where"), whereLine(null));
  await page.click("sensors-copy");
  assert.deepEqual(copied, [`HUB = "hub.home"\nTOKEN = "${token}"`]);
  assert.match(page.text("sensors-copied"), /^Copied\./);
  page.byId("sensors-sheet").close();
  await page.settle();
  assert.deepEqual([page.byId("sensors-lines").value, page.byId("sensors-token").hidden, page.byId("sensors-form").hidden, page.text("sensors-sheet-title")], ["", true, false, "Add a board"]);
  assert.equal(["page-room", "page-gadgets"].some((id) => page.byId(id).textContent.includes(token)), false, "the token is nowhere on the page once the sheet is shut");
});

test("a board is given the hub's bare name, which is the one its certificate is checked against, and the server's own name to look for when the hub has one, whatever name the phone is on", async () => {
  assert.deepEqual([serverName("https://my-server"), serverName(null), serverName("http://my-server"), serverName('https://x"\nTOKEN = "y')], ["my-server", null, null, null]);
  const link = readFileSync(new URL("./circuits/boards/gadget_link.py", import.meta.url), "utf8");
  assert.ok(link.includes("server_hostname=secrets.HUB") && link.includes('getattr(secrets, "SERVER", "")'), "the board's own program reads HUB as a bare name and SERVER as the name to look for");
  assert.match(whereLine(null), /^SERVER in the same file is the server's own name/);
  assert.doesNotMatch(whereLine("my-server"), /^SERVER/);
  const page = await openPage({ features: { sensors: true }, replies: { ...pageReplies(), ...byHand, "/api/sensors": { ...fromTheApi, boards: [] }, "POST /api/sensors/boards": () => replied(201, { board: { id: "room-door", name: "The door", role: "door" }, token, address: "https://my-server" }) } });
  await page.open("gadgets");
  await page.click("sensors-add");
  page.byId("sensors-id").value = "room-door";
  page.byId("sensors-name").value = "The door";
  page.byId("sensors-role").value = "door";
  window.location.origin = "https://server.example.ts.net";
  page.byId("sensors-form").requestSubmit();
  await page.settle();
  assert.deepEqual([page.shown("sensors-token"), page.byId("sensors-lines").value, page.text("sensors-where")], [true, `HUB = "hub.home"\nSERVER = "my-server"\nTOKEN = "${token}"`, whereLine("my-server")]);
});

test("a new token and Remove each ask first, say what stops working, and send one small ask", async () => {
  const page = await openPage({ features: { sensors: true }, replies: { ...pageReplies(), "POST /api/sensors/boards/room/token": { board: {}, token }, "DELETE /api/sensors/boards/room-window": { removed: "room-window" } } });
  await page.open("gadgets");
  await page.click(page.byId("sensors-boards").children[0].querySelectorAll("button")[0]);
  assert.match(page.view.confirmed[0], /^Give My room a new token\? Its old one stops working at once/);
  assert.deepEqual([page.byId("sensors-sheet").open, page.shown("sensors-token"), page.byId("sensors-lines").value.includes(token)], [true, true, true]);
  page.byId("sensors-sheet").close();
  await page.settle();
  await page.click(page.byId("sensors-boards").children[1].querySelectorAll("button")[1]);
  assert.match(page.view.confirmed[1], /^Remove Window\? Its token stops working at once and its readings are forgotten\.$/);
  assert.equal(page.text("sensors-status"), "Removed.");
  page.view.confirms = false;
  await page.click(page.byId("sensors-boards").children[0].querySelectorAll("button")[1]);
  assert.deepEqual(page.asks.filter((one) => one.method !== "GET").map((one) => `${one.method} ${one.path}`), ["POST /api/sensors/boards/room/token", "DELETE /api/sensors/boards/room-window"], "a no sends nothing");
});

test("the boards are added, given a new token and removed on the Gadgets page: each by name with when it was heard and no readings, never one that's a gadget itself, and none of it with the sensors off, for guests or locked down", async () => {
  const page = await openPage({ features: { sensors: true }, replies: { ...pageReplies(), "/api/sensors": { ...fromTheApi, boards: [...fromTheApi.boards, { ...fromTheApi.boards[0], id: "pad-1", name: "Game pad" }] } } });
  await page.open("gadgets");
  const rows = page.byId("sensors-boards").children;
  assert.deepEqual(rows.map((/** @type {any} */ one) => one.querySelector(".rl-name").textContent), ["My room", "Window", "Filament box"], "a gadget that sends readings is a gadget here, not a board as well");
  assert.match(rows[0].querySelector(".rl-line").textContent, /^A room's air, movement and light \u00b7 Heard /);
  assert.doesNotMatch(page.byId("gadgets-boards").textContent, /\u00b0C|humidity|lux/);
  assert.deepEqual(rows[0].querySelectorAll("button").map((/** @type {any} */ one) => one.getAttribute("aria-label")), ["Give My room a new token", "Remove My room"]);
  assert.deepEqual([page.shown("gadgets-boards"), page.shown("sensors-none"), page.shown("sensors-add"), page.byId("gadgets-boards").querySelector("a").getAttribute("href")], [true, false, false, "#room/sensors"], "with Pico gadgets on, Add a gadget is the one way to add one, and the old ones stay listed");
  const older = await openPage({ features: { sensors: true }, replies: { ...pageReplies(), ...byHand } });
  await older.open("gadgets");
  assert.deepEqual([older.shown("sensors-add"), older.byId("sensors-boards").children.length], [true, 3], "with it off, Add a board is as it was");
  const full = await openPage({ features: { sensors: true }, replies: { ...pageReplies(), ...byHand, "/api/sensors": { ...fromTheApi, most: 3 } } });
  await full.open("gadgets");
  assert.equal(full.shown("sensors-add"), false);
  const nothing = await openPage({ features: { sensors: true }, replies: { ...pageReplies(), "/api/sensors": { ...fromTheApi, boards: [] } } });
  await nothing.open("gadgets");
  assert.equal(nothing.shown("gadgets-boards"), false, "no old boards and nothing to add there");
  const none = await openPage({ features: { sensors: true }, replies: { ...pageReplies(), ...byHand, "/api/sensors": { ...fromTheApi, boards: [] } } });
  await none.open("gadgets");
  assert.deepEqual([none.shown("sensors-none"), none.shown("sensors-add"), none.byId("sensors-none").querySelector("a").getAttribute("href")], [true, true, "#circuits"]);
  assert.match(none.text("sensors-none"), /Lesson 21 in the circuit studio builds the one for your room, and 15 to 17 .*Add a gadget, which comes up once PICO_GADGETS is on\. Add a board here only if you'll copy its files on by hand\.$/);
  const off = await openPage({ features: {}, replies: pageReplies() });
  await off.open("gadgets");
  assert.deepEqual([off.shown("gadgets-boards"), off.asked("/api/sensors")], [false, 0]);
  const guest = await openPage({ features: { sensors: true }, replies: { ...pageReplies(), "/api/sensors": { ...fromTheApi, boards: [], guest: true } } });
  await guest.open("gadgets");
  assert.deepEqual([guest.shown("gadgets-boards"), guest.byId("sensors-boards").children.length], [false, 0]);
  const locked = await openPage({ features: { sensors: true }, replies: pageReplies() });
  await locked.open("gadgets");
  assert.equal(locked.byId("sensors-boards").children.length, 3);
  locked.replies["/api/gadgets"] = () => replied(423, { error: "The hub is locked down" });
  locked.replies["/api/sensors"] = () => replied(423, { error: "The hub is locked down" });
  await locked.pass(6_000);
  assert.deepEqual([locked.shown("gadgets-boards"), locked.byId("sensors-boards").children.length], [false, 0], "a lockdown empties it");
});

test("everything from the hub is drawn as text, and the token never goes into the address, storage or a log", () => {
  const card = readFileSync(new URL("./room-sensors.js", import.meta.url), "utf8");
  assert.doesNotMatch(card, /innerHTML|insertAdjacentHTML|document\.write|localStorage|sessionStorage|console\.|location\.(?:hash|search|href)/);
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  for (const id of ["sensors-card", "sensors-empty", "sensors-guest", "sensors-list", "sensors-add", "sensors-status", "sensors-load", "sensors-rules", "sensors-rules-list", "sensors-sheet", "sensors-form", "sensors-id", "sensors-name", "sensors-role", "sensors-go", "sensors-token", "sensors-lines", "sensors-copy", "sensors-copied", "sensors-boards", "sensors-none", "sensors-manage", "gadgets-boards"]) assert.ok(html.includes(`id="${id}"`) && card.includes(`part("${id}")`), id);
  assert.equal(featuresOf("all").sensors, true);
});

test("guests arriving, or a lockdown, shuts a board's sheet and takes its token away, and the sheet is the card's own child, so nothing hidden can hold the page", async () => {
  for (const [how, change] of /** @type {[string, (page: any) => void][]} */ ([
    ["guests", (page) => {
      page.replies["/api/gadgets"] = { guest: true, gadgets: [], kinds: ["pad"], most: 16, asking: null };
    }],
    ["lockdown", (page) => {
      page.replies["/api/gadgets"] = () => replied(423, { error: "The hub is locked down" });
    }],
  ])) {
    const page = await openPage({ features: { sensors: true }, replies: { ...pageReplies(), "POST /api/sensors/boards/room/token": { board: {}, token } } });
    await page.open("gadgets");
    assert.equal(page.byId("sensors-sheet").parentElement?.id, "gadgets-card");
    await page.click(page.byId("sensors-boards").children[0].querySelectorAll("button")[0]);
    assert.deepEqual([page.byId("sensors-sheet").open, page.byId("sensors-lines").value.includes(token)], [true, true], how);
    change(page);
    await page.pass(6_000);
    assert.deepEqual([page.byId("sensors-sheet").open, page.byId("sensors-lines").value, page.shown("gadgets-boards")], [false, "", false], how);
  }
});
