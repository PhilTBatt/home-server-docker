// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { away, featuresOf, pageReplies } from "./page-replies.js";
import { pageEvent } from "./page-dom.js";
import { offline, openPage, replied } from "./page-rig.js";
import { isUse, layersOf, measuredWords, namedAtRest, roomsOf, sizeWords, spread } from "./room-stack.js";

/** @typedef {Awaited<ReturnType<typeof openPage>>} Page */

const path = "/api/system/use";
const again = "/api/system/use/measure";
const gb = 1024;
const minute = 60_000;
const status = { uptimeSeconds: 1, memoryTotalMB: 6758, memoryAvailableMB: 2560, diskTotalGB: 231, diskAvailableGB: 30 };
/** @returns {import("./room-stack.js").Use} */
const use = () => structuredClone(pageReplies()[path]);
const part = (/** @type {string} */ id, /** @type {number} */ mb, more = {}) => ({ id, name: id, mb, atLeast: false, inside: [], ...more });
const side = (/** @type {number} */ freeMB, /** @type {any[]} */ parts) => ({ at: away(0), totalMB: 231 * gb, freeMB, alertMB: 23 * gb, parts });

/** @param {Record<string, unknown>} [replies] @param {string} [hash] */
const health = (replies = {}, hash = "#health") => openPage({ features: featuresOf("most"), replies: { ...pageReplies(), ...replies }, hash });
/** @param {Page} page @param {string} key */
const found = (page, key) => page.byId("server-room").querySelector(`[data-room="${key}"]`);
/** @param {Page} page @param {string} key */
const press = async (page, key) => {
  found(page, key).click();
  await page.settle();
};
/** @param {Page} page */
const said = (page) => page.byId("server-room").querySelector(".room-foot")?.children[0].textContent;
/** @param {Page} page */
const open = (page) => ["memory", "disk"].filter((id) => found(page, `tog-${id}`)?.getAttribute("aria-expanded") === "true");

test("only a whole answer is drawn: sizes that are real, sides that are there or null, and nothing else", () => {
  assert.equal(isUse(use()), true);
  assert.equal(isUse({ memory: null, disk: null, measuring: { memory: false, disk: false }, why: { memory: "off", disk: "off" } }), true);
  for (const spoil of /** @type {((one: any) => void)[]} */ ([(one) => delete one.disk, (one) => delete one.measuring.disk, (one) => (one.why = null), (one) => (one.why.disk = 1), (one) => (one.disk.totalMB = 0), (one) => (one.disk.freeMB = -1), (one) => (one.disk.at = "soon"), (one) => (one.disk.parts[0].mb = "9"), (one) => (one.disk.parts[0].inside = [{ name: 1, mb: 1 }]), (one) => delete one.disk.parts[0].atLeast])) {
    const one = use();
    spoil(one);
    assert.equal(isUse(one), false, String(spoil));
  }
});

test("sizes and ages are in few words, and nothing small is said to be 0 GB", () => {
  assert.deepEqual([sizeWords("disk", 62 * gb), sizeWords("disk", 300), sizeWords("memory", 920), sizeWords("memory", 40)], ["62 GB", "300 MB", "0.9 GB", "40 MB"]);
  const at = Date.parse(away(0));
  assert.deepEqual([-minute, 20_000, 5 * minute, 3 * 60 * minute, 30 * 60 * minute].map((later) => measuredWords(away(0), at + later)), ["Measured just now", "Measured just now", "Measured 5 min ago", "Measured 3 h ago", "Measured over a day ago"]);
});

test("the alert's space comes off what's free, and once it's reached there's none above it and it says now", () => {
  const far = layersOf("disk", side(30 * gb, [part("films", gb)]), true);
  assert.deepEqual(far.map((one) => [one.key, one.mb / gb, one.says]), [["alert", 23, "in 7 GB"], ["free", 7, "7 GB"], ["films", 1, "1 GB"]]);
  const near = layersOf("disk", side(12 * gb, [part("films", gb), part("rest", 0)]), true);
  assert.deepEqual(near.map((one) => [one.key, one.mb / gb, one.says]), [["alert", 12, "now"], ["films", 1, "1 GB"]], "a part of nothing has no layer");
});

test("low is the doctor's own line for the disk and the alert's for either, from whichever numbers are shown", () => {
  const low = (/** @type {typeof status} */ now, /** @type {any} */ got = null) => roomsOf(now, got).filter((one) => one.low).map((one) => one.name);
  assert.deepEqual([low(status), low({ ...status, diskAvailableGB: 96 }), low({ ...status, diskAvailableGB: 96, memoryAvailableMB: 600 })], [["Disk"], [], ["Memory"]]);
  const got = { ...use(), disk: null };
  assert.deepEqual(low({ ...status, diskAvailableGB: 96 }, { ...got, memory: { .../** @type {any} */ (got.memory), freeMB: 900, alertMB: 1000 } }), ["Memory"]);
  assert.deepEqual(low({ ...status, diskTotalGB: 0, diskAvailableGB: 0 }), []);
});

test("three parts are named at rest, and the rest takes the third when it's more than any of them; names never sit on each other or run off the end", () => {
  const names = (/** @type {number} */ rest) => namedAtRest(layersOf("disk", side(30 * gb, [part("a", 9000), part("b", 8000), part("c", 7000), part("d", 6000), part("rest", rest)]), false)).map((one) => one.key);
  assert.deepEqual([names(8500), names(9500)], [["alert", "a", "b", "c"], ["alert", "a", "b", "rest"]]);
  assert.deepEqual(spread([10, 12, 14, 200], [38, 55, 38, 38], 220), [16, 54, 109, 200]);
  assert.deepEqual(spread([10, 190, 195], [38, 38, 38], 200), [16, 144, 182]);
});

test("a low disk is counted, orange and drawn once: its row goes from the things to look at and other faults keep theirs", async () => {
  const doctor = { summary: "", state: "warn", checks: [{ name: "Jellyfin", state: "problem", detail: "Didn't answer.", next: null }, { name: "Disk", state: "warn", detail: "30 of 231 GB free, under a fifth.", next: null }] };
  const low = { ...use(), disk: { .../** @type {any} */ (use().disk), totalMB: 231 * gb, freeMB: 30 * gb, alertMB: 23 * gb } };
  const page = await health({ "/api/system/doctor": doctor, "/api/system/alerts": { ok: true, problems: [] }, "/api/system/status": status, [path]: low });
  const rows = () => page.byId("doctor-checks").querySelectorAll(".health-name").map((/** @type {any} */ one) => one.textContent);
  assert.deepEqual([page.text("doctor-summary"), rows()], ["2 things to look at", ["Jellyfin"]]);
  const orange = page.byId("server-room").querySelectorAll(".room-low");
  assert.deepEqual([orange.length, orange[0].querySelector(".room-head").textContent, orange[0].querySelector(".room-near").textContent], [1, "Disk30 GBfree of 231", "Alertin 7 GB"]);
  page.replies["/api/system/status"] = offline;
  await page.pass(61_000);
  assert.deepEqual(rows(), ["Jellyfin", "Disk"], "with no picture, the row says it");
});

test("a tap opens one at full width and shrinks the other, a layer or its name lifts and says what's inside, and a second tap puts each back", async () => {
  const page = await health();
  const room = page.byId("server-room");
  assert.deepEqual([open(page), room.className, room.querySelectorAll(".room-rest").length], [[], "room-pair", 2]);
  await press(page, "tog-disk");
  assert.deepEqual([open(page), room.className, room.querySelectorAll(".room-strip").length, room.querySelectorAll(".room-rest").length], [["disk"], "room-one", 1, 0]);
  assert.deepEqual(room.querySelectorAll(".room-name").map((/** @type {any} */ one) => one.textContent), ["Alertunder 47 GB", "Free above that254 GB", "Films and shows60 GB", "Apps in use31 GB", "App dataat least 14 GB", "System and the rest60 GB"]);
  await press(page, "who-films");
  assert.equal(room.querySelector(".room-inside").textContent, "Films and showsFilms40 GBShows20 GB");
  assert.deepEqual([room.querySelectorAll(".room-up").length, room.querySelectorAll('[aria-pressed="true"]').length], [1, 1]);
  await press(page, "who-films");
  assert.deepEqual([room.querySelector(".room-inside"), room.querySelectorAll(".room-up").length, room.querySelectorAll(".room-dim").length], [null, 0, 0]);
  room.querySelectorAll(".room-can").at(-1).dispatchEvent(pageEvent("click"));
  assert.equal(room.querySelector(".room-inside h4").textContent, "Films and shows", "the layer itself, the top one");
  await press(page, "who-apps");
  assert.equal(room.querySelector(".room-inside").textContent, "Apps in use7% of the disk");
  await press(page, "who-rest");
  await press(page, "tog-memory");
  assert.deepEqual([open(page), room.querySelector(".room-inside")], [["memory"], null]);
  await press(page, "tog-memory");
  assert.deepEqual([open(page), room.className], [[], "room-pair"]);
});

test("a refresh with new sizes keeps what's open, the lifted layer and the focus", async () => {
  const page = await health();
  await press(page, "tog-disk");
  await press(page, "who-films");
  const before = found(page, "who-films");
  before.focus();
  const next = use();
  /** @type {any} */ (next.disk).parts[0].mb = 80 * gb;
  page.replies[path] = next;
  await page.pass(61_000);
  const now = found(page, "who-films");
  assert.notEqual(now, before);
  assert.deepEqual([open(page), now.textContent, now.getAttribute("aria-pressed"), page.page.activeElement === now], [["disk"], "Films and shows80 GB", "true", true]);
  await page.pass(61_000);
  assert.equal(found(page, "who-films"), now, "the same sizes draw nothing again");
});

test("what uses it is asked only with Health open and in view, once a minute", async () => {
  const page = await health({}, "#more");
  await page.pass(130_000);
  assert.equal(page.asked(path), 0);
  await page.open("health");
  assert.equal(page.asked(path), 1);
  await page.pass(50_000);
  assert.equal(page.asked(path), 1);
  await page.pass(71_000);
  assert.equal(page.asked(path), 2);
  await page.open("more");
  await page.pass(180_000);
  assert.equal(page.asked(path), 2);
});

test("while it's measuring it's asked every 4 seconds, for 3 minutes at most, and not once Health is left", async () => {
  const page = await health({ [path]: { memory: null, disk: null, measuring: { memory: true, disk: true }, why: { memory: null, disk: null } } });
  assert.match(page.text("server-room"), /Measuring what uses them$/);
  page.forget();
  await page.pass(20_000, 1_000);
  assert.equal(page.asked(path), 5);
  await page.pass(3 * minute, 1_000);
  page.forget();
  await page.pass(2 * minute, 1_000);
  assert.ok(page.asked(path) <= 2, `${page.asked(path)} after the end`);
  const left = await health({ [path]: { ...use(), measuring: { memory: true, disk: false } } });
  await left.open("more");
  left.forget();
  await left.pass(30_000, 1_000);
  assert.equal(left.asked(path), 0);
  await left.pass(4 * minute, minute);
  await left.open("health");
  left.forget();
  await left.pass(9_000, 1_000);
  assert.ok(left.asked(path) >= 2, "coming back later starts the three minutes again");
  Object.assign(left.page, { hidden: true });
  left.forget();
  await left.pass(30_000, 1_000);
  assert.equal(left.asked(path), 0, "nor with the phone put away");
});

test("Measure again sends which one, says Measuring until it's in, and a second tap sends nothing", async () => {
  const page = await health({ [again]: () => ({ ...use(), measuring: { memory: false, disk: true } }) });
  await press(page, "tog-disk");
  assert.equal(said(page), "Measured 5 min ago");
  page.replies[path] = { ...use(), measuring: { memory: false, disk: true } };
  page.forget();
  await press(page, "measure");
  await press(page, "measure");
  assert.deepEqual(page.asks.filter((one) => one.path === again).map((one) => [one.method, one.body]), [["POST", { what: "disk" }]]);
  assert.deepEqual([said(page), found(page, "measure").getAttribute("aria-disabled")], ["Measuring", "true"]);
  const done = use();
  /** @type {any} */ (done.disk).at = new Date(Date.now()).toISOString();
  page.replies[path] = done;
  await page.pass(4_500);
  assert.deepEqual([said(page), found(page, "measure").getAttribute("aria-disabled")], ["Measured just now", "false"]);
  page.replies[again] = () => replied(423, { error: "Locked down" });
  await press(page, "measure");
  assert.equal(said(page), "Couldn't measure it: Locked down.");
});

test("a press that couldn't be sent for one doesn't stop the other's measuring being followed", async () => {
  const page = await health({ [path]: { ...use(), measuring: { memory: true, disk: false } }, [again]: () => replied(500, { error: "no" }) });
  await press(page, "tog-disk");
  await press(page, "measure");
  page.forget();
  await page.pass(4_500);
  assert.equal(page.asked(path), 1);
});

test("an answer asked for before Measure again was pressed can't say it's finished", async () => {
  const page = await health();
  await press(page, "tog-disk");
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  page.replies[path] = () => new Promise((done) => waiting.push(done));
  page.replies[again] = { ...use(), measuring: { memory: false, disk: true } };
  await page.pass(61_000);
  await press(page, "measure");
  waiting[0](use());
  await page.settle();
  assert.equal(said(page), "Measuring");
});

test("a side that isn't there is today's bar and why, never an empty picture, and an older API or guest mode is the bars alone", async () => {
  const page = await health({ [path]: { ...use(), disk: null, why: { memory: null, disk: "The disk couldn't be measured just now" } } });
  const room = page.byId("server-room");
  const seen = () => [room.querySelectorAll(".room-rest").length, room.querySelectorAll(".health-bar").length, room.querySelectorAll(".room-why").filter((/** @type {any} */ one) => page.shown(one)).map((/** @type {any} */ one) => one.textContent)];
  assert.deepEqual(seen(), [1, 1, ["The disk couldn't be measured just now"]]);
  await press(page, "tog-memory");
  assert.deepEqual(seen(), [0, 1, ["The disk couldn't be measured just now"]], "said once");
  assert.equal(found(page, "tog-disk"), null, "nothing to open");
  for (const [code, why] of /** @type {const} */ ([[404, []], [409, []], [500, ["What uses them couldn't be read"]]])) {
    const old = await health({ [path]: () => replied(code, { error: "no" }) });
    const box = old.byId("server-room");
    assert.deepEqual([box.querySelectorAll(".room-rest").length, box.querySelectorAll(".health-bar").length, box.querySelectorAll(".room-why").filter((/** @type {any} */ one) => old.shown(one)).map((/** @type {any} */ one) => one.textContent)], [0, 2, [...why]], String(code));
  }
});

test("one missed answer keeps the picture for three minutes and no longer, and a picture from hours ago says so at rest", async () => {
  const page = await health();
  const pictures = () => page.byId("server-room").querySelectorAll(".room-rest").length;
  page.replies[path] = offline;
  await page.pass(65_000);
  assert.equal(pictures(), 2);
  await page.pass(3 * minute);
  assert.equal(pictures(), 0);
  page.replies[path] = use();
  await page.pass(61_000);
  assert.equal(pictures(), 2);
  page.replies[path] = () => replied(409, { error: "Not in guest mode" });
  await page.pass(61_000);
  assert.equal(pictures(), 0, "a refusal takes it at once");
  const old = use();
  /** @type {any} */ (old.disk).at = away(-5 * 60 * minute);
  const late = await health({ [path]: old });
  assert.deepEqual(late.byId("server-room").querySelectorAll(".room-old").filter((/** @type {any} */ one) => late.shown(one)).map((/** @type {any} */ one) => one.textContent), ["Measured 5 h ago"]);
});

test("guests arriving takes the names away at once, and an answer asked for before then is dropped", async () => {
  const mode = pageReplies()["/api/mode"];
  const page = await health();
  const pictures = () => page.byId("server-room").querySelectorAll(".room-rest").length;
  assert.equal(pictures(), 2);
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  page.replies[path] = () => new Promise((done) => waiting.push(done));
  await page.pass(61_000);
  assert.equal(waiting.length, 1);
  page.replies["/api/mode"] = { ...mode, mode: "guest" };
  await page.pass(11_000);
  assert.equal(pictures(), 0);
  waiting[0](use());
  await page.settle();
  assert.equal(pictures(), 0);
});

test("a long list inside is cut to twenty with the others added up, and a name from outside is only ever words", async () => {
  const odd = use();
  /** @type {any} */ (odd.memory).parts[4].inside = Array.from({ length: 30 }, (_, i) => ({ name: `<b>app-${i}</b>`, mb: 10 }));
  const page = await health({ [path]: odd });
  await press(page, "tog-memory");
  await press(page, "who-others");
  const rows = page.byId("server-room").querySelectorAll(".room-inside li").map((/** @type {any} */ one) => one.textContent);
  assert.deepEqual([rows.length, rows[0], rows.at(-1)], [20, "<b>app-0</b>10 MB", "11 more110 MB"]);
  assert.doesNotMatch(readFileSync(new URL("./room-stack.js", import.meta.url), "utf8"), /innerHTML|setAttribute\("style"|insertAdjacent/);
});
