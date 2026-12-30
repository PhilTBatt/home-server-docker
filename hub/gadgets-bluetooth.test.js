// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { boxOf, doingWords, endWords, failedSays, isBluetoothReply, isStuck, lookOpenMs, lookShutMs, needWords, nowWords, onSays, pairSays, quickMs, quietAfterMs, setUpCommand, shortWords, sumWords, troubleWords, waitsForPress } from "./gadgets-bluetooth.js";
import { pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";

const padA = { id: "0123456789ab", name: "Example Pad", connected: true };
const padB = { id: "ba9876543210", name: "Other Pad", connected: false };
const fromTheApi = { at: "2026-12-14T08:04:50Z", on: true, needs: [], pads: [padA], service: "on", doing: null, last: null };
const paired = { what: "pair", said: "paired", name: "Example Pad", found: 1, others: 3, again: false, at: "2026-12-14T08:04:58.000Z", heard: false };
const now = Date.parse("2026-12-14T08:05:00.000Z");
const ended = (/** @type {object} */ more) => /** @type {any} */ ({ ...fromTheApi, last: { ...paired, ...more } });
const like = (/** @type {object} */ more) => /** @type {any} */ ({ ...fromTheApi, ...more });
const route = "/api/gadgets/bluetooth";

/** @type {(replies?: Record<string, unknown>) => Promise<any>} */
const opened = async (replies = {}) => {
  const page = await openPage({ replies: { ...pageReplies(), ...replies } });
  await page.open("gadgets");
  await page.settle();
  return page;
};
const words = (/** @type {any} */ page, /** @type {string} */ id) => page.byId(`gadgets-bt-${id}`).textContent;
const rows = (/** @type {any} */ page) => page.byId("gadgets-bt-pads").children.map((/** @type {any} */ one) => [one.querySelector(".rl-name").textContent, one.querySelector(".rl-line").textContent]);

test("the phone takes only a Bluetooth reply of the hub's own shape, with no room in it for a device's address", () => {
  for (const good of [fromTheApi, like({ at: null, on: null, pads: [] }), ended({}), like({ doing: { what: "pair", step: "looking", seconds: 3, others: 2 } })]) assert.equal(isBluetoothReply(good), true, JSON.stringify(good));
  for (const odd of [null, [], {}, like({ at: "now" }), like({ on: "yes" }), like({ needs: ["<b>"] }), like({ service: "off" }), like({ pads: [{ ...padA, id: "00:00:5E:00:53:A1" }] }), like({ pads: [{ ...padA, name: "a\u202eb" }] }), like({ pads: [{ ...padA, name: "n".repeat(41) }] }), like({ pads: Array.from({ length: 17 }, () => padA) }), like({ doing: { what: "off", step: "looking", seconds: 1, others: 0 } }), like({ doing: { what: "pair", step: "looking", seconds: -1, others: 0 } }), ended({ said: "Paired!" }), ended({ name: "a\u0007" }), ended({ heard: "yes" }), ended({ at: "then" })]) assert.equal(isBluetoothReply(odd), false, JSON.stringify(odd)?.slice(0, 90));
});

test("everything the hub can say is missing, and every way pairing can end, has plain words here, and each command is one that's really there", () => {
  const api = readFileSync(new URL("../api/src/modules/gadgets/bluetooth.ts", import.meta.url), "utf8");
  const list = (/** @type {string} */ name) => /** @type {string[]} */ (JSON.parse(new RegExp(`export const ${name} = (\\[[^\\]]+\\]) as const`).exec(api)?.[1] ?? "[]"));
  assert.deepEqual([...list("bluetoothNeeds")].sort(), Object.keys(needWords).sort());
  const ends = [...list("bluetoothEnds"), ...list("bluetoothFails")];
  assert.ok(ends.length >= 20);
  const unknown = endWords(ended({ said: "danced" }), now);
  for (const said of ends) {
    const reply = ended({ said });
    const text = [endWords(reply, now), ...boxOf(reply).say].filter((one) => one !== "");
    assert.equal(text.length, 1, said);
    assert.notEqual(text[0], unknown, said);
    assert.match(text[0], /^[A-Z].*[.:]$/, said);
  }
  for (const one of [...Object.values(needWords), ...Object.values(troubleWords)]) for (const file of one.run?.match(/host\/[a-z-]+\.sh/g) ?? []) readFileSync(new URL(`../${file}`, import.meta.url));
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.ok(html.includes("An Xbox pad remembers one Bluetooth device at a time, so pairing it with your phone un-pairs it from the server, and the other way round."));
  assert.ok(html.includes(`>${pairSays}</button>`));
});

test("what's missing is said with the one command that puts it right, once however many things it mends", () => {
  assert.deepEqual(boxOf(like({ needs: ["switch", "service", "lines"] })), { say: [needWords.switch.say, needWords.service.say, needWords.lines.say], run: [setUpCommand] });
  assert.deepEqual(boxOf(like({ needs: ["switch", "bluez"] })).run, [`sudo apt install bluez && ${setUpCommand}`], "installing it and setting it up is one line, not that and half of it again");
  assert.deepEqual(boxOf(like({ needs: ["hard"] })).run, [], "a key on the server has no command");
  assert.deepEqual(boxOf(like({})), { say: [], run: [] });
  assert.deepEqual([isStuck(like({ needs: ["lines"] })), isStuck(like({ needs: ["switch"] })), isStuck(like({})), isStuck(ended({ said: "old", what: "look" })), isStuck({ ...ended({ said: "old", what: "look" }), at: null, on: null })], [false, true, false, false, true], "another make of controller pairs without the two lines, so they never stop it");
});

test("the fold says whether Bluetooth is on and how many controllers are paired and connected, in one line", () => {
  assert.equal(sumWords(like({})), "On, with 1 controller paired, connected");
  assert.equal(sumWords(like({ pads: [padB] })), "On, with 1 controller paired, not connected");
  assert.equal(sumWords(like({ pads: [padA, padB] })), "On, with 2 controllers paired, 1 connected");
  assert.equal(sumWords(like({ pads: [padB, { ...padB, id: "aaaaaaaaaaaa" }] })), "On, with 2 controllers paired, none connected");
  assert.equal(sumWords(like({ pads: [] })), "On, with no controller paired");
  assert.equal(sumWords(like({ on: false })), "Off");
  assert.equal(sumWords(like({ needs: ["switch"], on: false })), "Needs something set up first");
  assert.equal(sumWords(like({ at: null, on: null, doing: { what: "look", step: "asked", seconds: 0, others: 0 } })), "Looking");
  assert.equal(sumWords(like({ doing: { what: "pair", step: "looking", seconds: 9, others: 0 } })), "Looking for a controller");
  assert.deepEqual([nowWords(like({})), nowWords(like({ pads: [] })), nowWords(like({ on: false })), nowWords(like({ on: false, needs: ["switch"] })), nowWords(like({ at: null, on: null }))], ["Bluetooth is on. Paired with the server:", "Bluetooth is on, with no controller paired.", "Bluetooth is off on the server.", "Needs something set up first.", "Not looked at yet."]);
});

test("it says it's working only once the hub has heard a button, and what to try when nothing comes", () => {
  const at = Date.parse(paired.at);
  assert.equal(endWords(ended({}), at + 1_000), "Paired with Example Pad. Now press any button on it.");
  const quiet = endWords(ended({}), at + quietAfterMs);
  assert.match(quiet, /hasn't heard a button from it yet.*flashes fast, tap Forget beside it, hold its pair button and pair it again\.$/);
  assert.match(endWords({ ...ended({}), needs: ["lines"] }, at + quietAfterMs), /that's the two missing lines above/);
  assert.equal(endWords(ended({ heard: true }), at + quietAfterMs), "Example Pad is working: the hub heard a button.");
  for (const said of ["paired", "apart"]) assert.doesNotMatch(endWords(ended({ said }), at), /working/);
  assert.match(endWords({ ...ended({}), service: "none" }, at), /Its buttons do nothing yet, because the server's pad service hasn't joined the hub\. On the server, in ~\/docker, bash host\/pad\.sh status/);
  assert.match(endWords({ ...ended({}), service: "quiet" }, at), /has gone quiet/);
  assert.match(endWords(ended({ found: 2 }), at), / 2 were asking, so this is the nearest one\./);
  assert.match(endWords(ended({ again: true }), at), /forgotten and paired afresh/);
  assert.match(endWords(ended({ said: "nothing", name: null, others: 1 }), at), /^No controller was found in a minute\. 1 other thing nearby, and none/);
  assert.deepEqual([waitsForPress(ended({}), at + 60_000), waitsForPress(ended({ heard: true }), at), waitsForPress(ended({}), at + 6 * 60_000), waitsForPress(like({}), at)], [true, false, false, false]);
  const doing = { what: /** @type {const} */ ("pair"), step: "looking", seconds: 20, others: 2 };
  assert.match(doingWords(doing), /for a minute at most.*2 other things nearby, left alone\.$/);
  assert.equal(doingWords({ ...doing, step: "asked", seconds: 1 }), "Asking the server.");
  assert.equal(doingWords({ ...doing, step: "asked" }), "Waiting for the server's runner to start.");
});

test("the dropdown says in a word or two how Bluetooth is, short enough for half a phone", () => {
  const says = [like({}), like({ pads: [padB] }), like({ pads: [padA, { ...padB, connected: true }] }), like({ on: false }), like({ needs: ["switch"], on: false }), like({ at: null, on: null }), like({ at: null, on: null, doing: { what: "look", step: "asked", seconds: 0, others: 0 } }), like({ doing: { what: "pair", step: "looking", seconds: 9, others: 0 } })].map(shortWords);
  assert.deepEqual(says, ["1 connected", "On", "2 connected", "Off", "Not set up", "Not looked at", "Looking", "Pairing"]);
});

test("Bluetooth is a shut dropdown before the gadgets, which grow, with one main button", async () => {
  const page = await opened();
  const card = page.byId("gadgets-card").querySelectorAll("[id]").map((/** @type {any} */ one) => one.id);
  assert.ok(card.indexOf("gadgets-bluetooth") >= 0 && card.indexOf("gadgets-bluetooth") < card.indexOf("gadgets-list"));
  const fold = page.byId("gadgets-bluetooth");
  assert.deepEqual([page.shown("gadgets-bluetooth"), fold.open === true, fold.querySelector(".gg-set-name").textContent, words(page, "sub")], [true, false, "Bluetooth", "1 connected"]);
  assert.deepEqual([words(page, "now"), page.byId("gadgets-bt-go").hidden, words(page, "go"), page.byId("gadgets-bt-look").hidden, page.byId("gadgets-bt-needs").hidden, page.byId("gadgets-bt-how").hidden], ["Bluetooth is on. Paired with the server:", false, pairSays, true, true, false]);
  assert.deepEqual(rows(page), [["Example Pad", "Connected"]]);
  assert.equal(page.asked(`${route}/look`, "POST"), 0, "what the server said ten seconds ago isn't asked for again");
});

test("tapping Pair a controller follows it to the end, step by step, and then waits for a press", async () => {
  let step = like({});
  const page = await opened({ [`${route}/pair`]: () => step, [route]: () => step });
  step = like({ doing: { what: "pair", step: "asked", seconds: 0, others: 0 } });
  await page.byId("gadgets-bt-go").click();
  await page.settle();
  assert.deepEqual([page.asks.filter((/** @type {any} */ one) => one.path === `${route}/pair`).map((/** @type {any} */ one) => one.method), words(page, "said"), page.byId("gadgets-bt-go").disabled, page.byId("gadgets-bt-how").hidden], [["POST"], "Asking the server.", true, true]);
  assert.equal(page.byId("gadgets-bt-pads").querySelector("button").disabled, true, "nothing's forgotten meanwhile");
  step = like({ doing: { what: "pair", step: "looking", seconds: 4, others: 2 } });
  await page.pass(quickMs);
  assert.deepEqual([words(page, "said"), words(page, "sub")], ["Looking for a controller, for a minute at most. Its light should be flashing fast. 2 other things nearby, left alone.", "Pairing"]);
  step = { ...ended({ name: "Other Pad", at: new Date(now + 5_000).toISOString() }), pads: [padA, { ...padB, connected: true }] };
  await page.pass(quickMs);
  assert.deepEqual([words(page, "said"), page.byId("gadgets-bt-go").disabled, rows(page).length], ["Paired with Other Pad. Now press any button on it.", false, 2]);
  step = { ...step, last: { ...step.last, heard: true } };
  await page.pass(quickMs);
  assert.equal(words(page, "said"), "Other Pad is working: the hub heard a button.");
  const asked = page.asked(route);
  await page.pass(quickMs * 2, quickMs);
  assert.ok(page.asked(route) - asked <= 1, "and then it's back to the page's own pace");
});

test("Bluetooth that's off has Turn Bluetooth on as its one button, and something missing has the command in its place", async () => {
  const off = await opened({ [route]: like({ on: false, pads: [] }), [`${route}/on`]: like({ on: false, pads: [], doing: { what: "on", step: "asked", seconds: 0, others: 0 } }) });
  assert.deepEqual([words(off, "go"), off.byId("gadgets-bt-how").hidden], [onSays, true]);
  await off.byId("gadgets-bt-go").click();
  await off.settle();
  assert.deepEqual([off.asked(`${route}/on`, "POST"), off.asked(`${route}/pair`, "POST"), words(off, "said")], [1, 0, "Turning Bluetooth on."]);
  const stuck = await opened({ [route]: like({ on: false, needs: ["switch"], pads: [] }), [`${route}/look`]: like({}) });
  assert.deepEqual([stuck.byId("gadgets-bt-go").hidden, stuck.byId("gadgets-bt-look").hidden, stuck.byId("gadgets-bt-needs").children.map((/** @type {any} */ one) => one.textContent)], [true, false, [needWords.switch.say, "On the server, in ~/docker, run this:", setUpCommand]]);
  await stuck.byId("gadgets-bt-look").click();
  await stuck.settle();
  assert.deepEqual([words(stuck, "sub"), stuck.byId("gadgets-bt-needs").hidden, stuck.byId("gadgets-bt-go").hidden], ["1 connected", true, false]);
});

test("Forget asks first, names the one controller, and never sends anything but its id", async () => {
  const page = await opened({ [route]: like({ pads: [padA, padB] }), [`${route}/${padB.id}`]: like({ pads: [padA], last: { ...paired, what: "forget", said: "away", name: "Other Pad" } }) });
  const forget = () => page.byId("gadgets-bt-pads").querySelectorAll("button")[1];
  assert.equal(forget().getAttribute("aria-label"), "Forget Other Pad on the server's Bluetooth");
  page.view.confirms = false;
  await forget().click();
  await page.settle();
  assert.equal(page.asked(`${route}/${padB.id}`, "DELETE"), 0);
  page.view.confirms = true;
  await forget().click();
  await page.settle();
  assert.match(page.view.confirmed.at(-1), /^Forget Other Pad\? .*paired again.*Its buttons on this page are kept\.$/);
  const sent = page.asks.find((/** @type {any} */ one) => one.path === `${route}/${padB.id}`);
  assert.deepEqual([sent.method, sent.body ?? null, rows(page), words(page, "said")], ["DELETE", null, [["Example Pad", "Connected"]], "Other Pad is forgotten. It has to be paired again to work here."]);
});

test("the server is looked at again by itself, not often, and never while the page is away", async () => {
  const old = like({ at: "2026-12-14T07:00:00Z" });
  const page = await opened({ [route]: old, [`${route}/look`]: old });
  assert.equal(page.asked(`${route}/look`, "POST"), 1, "an old answer is asked for again as the page opens");
  await page.pass(60_000, 5_000);
  assert.equal(page.asked(`${route}/look`, "POST"), 1);
  await page.pass(lookShutMs, 5_000);
  assert.equal(page.asked(`${route}/look`, "POST"), 2, "every few minutes while it's shut");
  page.byId("gadgets-bluetooth").open = true;
  await page.pass(lookOpenMs - 5_000, 5_000);
  assert.equal(page.asked(`${route}/look`, "POST"), 3, "and every minute while it's open");
  await page.back();
  await page.pass(lookShutMs * 2, 30_000);
  assert.equal(page.asked(`${route}/look`, "POST"), 3);
  for (const late of [old, like({ doing: { what: "pair", step: "looking", seconds: 3, others: 0 } })]) {
    /** @type {(reply: unknown) => void} */
    let answer = () => undefined;
    const left = await openPage({ replies: { ...pageReplies(), [route]: () => new Promise((done) => (answer = done)) } });
    await left.open("gadgets");
    await left.back();
    answer(late);
    await left.settle();
    await left.pass(quickMs * 3);
    assert.deepEqual([left.asked(route), left.asked(`${route}/look`, "POST")], [1, 0], "an answer that comes after the page is left starts nothing");
  }
});

test("a refusal, a hub that can't be reached, dev chores off, guests and a lockdown each say so or show nothing, and never leave a name behind", async () => {
  const busy = await opened({ [`${route}/pair`]: () => replied(409, { error: "The server's runner is busy with another job" }) });
  await busy.byId("gadgets-bt-go").click();
  await busy.settle();
  assert.deepEqual([words(busy, "said"), busy.byId("gadgets-bt-go").disabled], ["Couldn't do that: The server's runner is busy with another job.", false]);
  const cut = await opened({ [`${route}/pair`]: () => offline });
  await cut.byId("gadgets-bt-go").click();
  await cut.settle();
  assert.equal(words(cut, "said"), "Couldn't reach the API.");
  const broken = await opened({ [route]: () => replied(500, { error: "starting" }) });
  assert.deepEqual([broken.shown("gadgets-bluetooth"), broken.byId("gadgets-load").textContent.startsWith(failedSays.slice(0, -1)), broken.byId("gadgets-list").children.length], [false, true, 1], "the gadgets themselves are still there");
  const off = await opened({ [route]: () => replied(404, { error: "Pairing a controller from the phone needs dev chores: set CHORES to on in api/.env" }) });
  assert.deepEqual([off.shown("gadgets-bluetooth"), words(off, "sub"), words(off, "now"), off.byId("gadgets-bt-go").hidden, off.byId("gadgets-bt-look").hidden], [true, "Not set up", "Pairing a controller from the phone needs dev chores: set CHORES to on in api/.env.", true, true]);
  for (const [name, reply] of /** @type {[string, () => unknown][]} */ ([["guests", () => ({ guest: true })], ["a lockdown", () => replied(423, { error: "locked" })]])) {
    const page = await opened({ [route]: ended({}) });
    assert.equal(rows(page).length, 1);
    page.replies[route] = reply;
    await page.pass(6_000);
    assert.deepEqual([page.shown("gadgets-bluetooth"), rows(page), words(page, "said"), words(page, "sub")], [false, [], "", ""], name);
  }
});

test("a tap while the page is looking by itself is kept and sent next, never dropped, and dropped only if guests come first", async () => {
  const old = like({ at: "2026-12-14T07:00:00Z" });
  /** @type {(value: unknown) => void} */
  let looked = () => undefined;
  const looks = { [route]: old, [`${route}/look`]: () => new Promise((done) => (looked = done)), [`${route}/pair`]: like({ doing: { what: "pair", step: "asked", seconds: 0, others: 0 } }) };
  const page = await opened(looks);
  await page.byId("gadgets-bt-go").click();
  await page.settle();
  assert.deepEqual([page.asked(`${route}/pair`, "POST"), page.byId("gadgets-bt-go").disabled], [0, true], "the button shows the tap was taken");
  looked(like({}));
  await page.settle();
  assert.deepEqual([page.asked(`${route}/pair`, "POST"), words(page, "said")], [1, "Asking the server."]);
  const guests = await opened(looks);
  await guests.byId("gadgets-bt-go").click();
  guests.replies[route] = { guest: true };
  await guests.pass(6_000);
  looked(like({}));
  await guests.settle();
  assert.equal(guests.asked(`${route}/pair`, "POST"), 0);
});

test("one quick read that fails while pairing is put right by the page's own next read, and the steps carry on", async () => {
  const step = like({ doing: { what: "pair", step: "looking", seconds: 4, others: 0 } });
  const page = await opened({ [`${route}/pair`]: step });
  page.replies[route] = offline;
  await page.byId("gadgets-bt-go").click();
  await page.settle();
  await page.pass(quickMs + 100);
  page.replies[route] = { ...ended({ name: "Other Pad" }) };
  await page.pass(6_000, 500);
  assert.match(words(page, "said"), /^Paired with Other Pad/);
});
