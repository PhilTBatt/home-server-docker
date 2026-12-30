// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileTokenNote } from "./gadgets-card.js";
import { ownFiles, setupName } from "./gadgets-pico.js";
import { picoDrawing } from "./gadgets-shapes.js";
import { pageReplies } from "./page-replies.js";
import { pageEvent } from "./page-dom.js";
import { openPage } from "./page-rig.js";

const api = (/** @type {string} */ name) => readFileSync(new URL(`../api/src/modules/gadgets/${name}`, import.meta.url), "utf8");
const { "/api/gadgets": fromTheApi } = /** @type {any} */ (pageReplies());
const names = { camera: "camera_key.h", handheld: "home-hub-drive.json" };
const kinds = {
  kinds: [{ id: "controller", name: "Controller", parts: ["screen"] }, { id: "camera", name: "Camera board", parts: [] }, { id: "handheld", name: "Handheld", parts: [] }, { id: "test", name: "Test board", parts: [] }],
  parts: [{ id: "screen", name: "Screen", kinds: ["controller"] }],
  options: [],
  rootThere: true,
};
const at = "2026-12-14T08:05:00.000Z";
const gadget = (/** @type {string} */ kind, /** @type {string[]} */ parts) => ({ id: `${kind}-1`, name: `My ${kind}`, kind, parts, addedAt: "2026-12-13T19:00:00.000Z", tokenAt: at, heardAt: null, from: null, seen: [], changed: [], defaults: {}, inMenu: {}, names: [], buttons: {}, labels: {}, ...(kind in names ? {} : { version: "2d277845a096" }) });
const all = [gadget("camera", []), gadget("handheld", []), gadget("controller", ["screen"])];
const steps = (/** @type {any} */ page) => page.byId("gadgets-file").querySelectorAll("li").map((/** @type {any} */ one) => one.textContent);

test("a camera board and a handheld are given a file of their own, with their own words for where it goes and none about a Pico", async () => {
  const setups = Object.fromEntries(all.map(({ id, kind }) => [`POST /api/gadgets/${id}/setup`, { id, name: /** @type {Record<string, string>} */ (names)[kind] ?? setupName, text: "made up", version: "2d277845a096" }]));
  const page = await openPage({ features: {}, replies: { ...pageReplies(), "/api/gadgets": { ...fromTheApi, gadgets: all }, "/api/gadgets/pico": kinds, ...setups } });
  await page.open("gadgets");
  const setUp = async (/** @type {number} */ place) => {
    const button = page.byId("gadgets-list").children[place].querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === "Set it up again");
    await page.click(button);
    const makes = page.byId("gadgets-setup-form").querySelector("p").textContent;
    const wifi = page.shown("gadgets-setup-wifi");
    const first = page.shown("gadgets-new-pico");
    for (const [id, value] of [["gadgets-wifi-name", "made-up wifi"], ["gadgets-wifi-password", "made up words"], ["gadgets-address", "192.168.50.2"]]) page.byId(id).value = value;
    page.byId("gadgets-setup-form").requestSubmit();
    await page.settle();
    const seen = { makes, wifi, shown: page.shown("gadgets-file"), status: page.text("gadgets-setup-status"), holds: page.byId("gadgets-file").querySelector("p").textContent, where: page.byId("gadgets-file").querySelector("h3").textContent, steps: steps(page), more: page.text("gadgets-file-guide"), save: page.text("gadgets-file-save"), first, trouble: page.shown("gadgets-file-trouble") };
    page.byId("gadgets-sheet").close();
    await page.settle();
    return seen;
  };
  const pico = await setUp(2);
  for (const [place, kind] of [[0, "camera"], [1, "handheld"]]) {
    const own = ownFiles[kind];
    const seen = await setUp(Number(place));
    assert.deepEqual(seen, { makes: own.makes, wifi: kind === "camera", shown: true, status: "", holds: own.holds, where: own.where, steps: own.steps, more: own.more, save: `Save ${/** @type {Record<string, string>} */ (names)[kind]}`, first: false, trouble: false }, String(kind));
    assert.doesNotMatch(JSON.stringify(seen), /Thonny|MicroPython|Pico|gadget-setup/);
  }
  assert.deepEqual(await setUp(2), pico, "and a Pico's own words come back after them");
  assert.equal(pico.save, `Save ${setupName}`);
  assert.match(pico.steps[1], /Thonny/);
  assert.deepEqual([pico.first, pico.trouble], [true, true]);
  const asked = page.asks.filter((/** @type {any} */ one) => one.method === "POST").map((/** @type {any} */ one) => Object.keys(one.body).sort().join(","));
  assert.deepEqual(asked, ["address,wifiName,wifiPassword", "address,wifiName,wifiPassword", "address", "address,wifiName,wifiPassword"]);
});

test("a camera board and a handheld are shown as what they are: no Pico drawn, nothing to fit and no program version, and heard from like any other", async () => {
  const update = { runs: null, heardAt: new Date().toISOString(), ready: false, allowed: 0, last: null, board: null };
  const page = await openPage({ features: {}, replies: { ...pageReplies(), "/api/gadgets": { ...fromTheApi, gadgets: all.map((one) => ({ ...one, update })) }, "/api/gadgets/pico": kinds } });
  await page.open("gadgets");
  const cards = page.byId("gadgets-list").children.map((/** @type {any} */ card) => ({ words: card.textContent, small: card.querySelectorAll(".gg-pic-body").map((/** @type {any} */ one) => one.getAttribute("d")), drawn: card.querySelectorAll(".gg-draw svg").length, acts: card.querySelectorAll(".gg-acts button").map((/** @type {any} */ one) => one.textContent) }));
  const pico = picoDrawing({ kind: "", name: "", parts: [] }).body;
  assert.equal(new Set(cards.map((/** @type {any} */ card) => card.small[0])).size, 3, "each has a row picture of its own");
  for (const card of cards.slice(0, 2)) {
    assert.equal(card.small.length, 1);
    assert.notEqual(card.small[0], pico);
    assert.deepEqual([card.drawn, card.acts], [0, ["Set it up again", "New token", "Remove"]]);
    assert.doesNotMatch(card.words, /Pico|fitted|program|version|undefined/);
    assert.match(card.words, /On\./);
  }
  assert.deepEqual([cards[2].drawn, /newest program is version 2d277845a096/.test(cards[2].words)], [1, true], "a controller still is a Pico");
  page.byId("gadgets-list").children[1].querySelectorAll(".gg-acts button")[0].click();
  await page.settle();
  page.byId("gadgets-address").value = "203.0.113.9";
  page.byId("gadgets-setup-form").requestSubmit();
  await page.settle();
  assert.match(page.text("gadgets-setup-status"), /at home it starts 192\.168/);
  page.byId("gadgets-sheet").close();
  await page.settle();
  await page.click("gadgets-add");
  for (const [kind, asked] of [["camera", false], ["handheld", false], ["test", true]]) {
    page.byId("gadgets-add-kind").value = kind;
    page.byId("gadgets-add-kind").dispatchEvent(pageEvent("change"));
    await page.settle();
    assert.deepEqual([page.shown("gadgets-add-about"), page.shown("gadgets-add-fitted")], [true, asked], `adding a ${kind}`);
  }
});

test("a new token for a camera board or a handheld says nothing of a Pico's file", async () => {
  const token = "t".repeat(43);
  const page = await openPage({ features: {}, replies: { ...pageReplies(), "/api/gadgets": { ...fromTheApi, gadgets: all }, "/api/gadgets/pico": kinds, "POST /api/gadgets/camera-1/token": { gadget: all[0], token }, "POST /api/gadgets/handheld-1/token": { gadget: all[1], token } } });
  await page.open("gadgets");
  for (const place of [0, 1]) {
    await page.click(page.byId("gadgets-list").children[place].querySelectorAll("button").find((/** @type {any} */ one) => one.textContent === "New token"));
    assert.deepEqual([page.byId("gadgets-lines").value, page.text("gadgets-where")], [token, fileTokenNote]);
    page.byId("gadgets-sheet").close();
    await page.settle();
  }
  assert.doesNotMatch(fileTokenNote, /Pico|secrets/);
});

test("the files with a key in them are left out of git wherever they're put, since the repo's public", () => {
  const ignored = readFileSync(new URL("../.gitignore", import.meta.url), "utf8").split("\n");
  for (const name of [setupName, ...Object.values(names)]) assert.ok(ignored.includes(name), name);
});

test("the names are the ones the hub gives, the words name them, and what holds a password says so", () => {
  for (const [kind, name] of Object.entries(names)) {
    assert.ok(api(`${kind}-file.ts`).includes(`name: "${name}"`), kind);
    const own = ownFiles[kind];
    for (const words of [own.makes, own.steps[0], own.steps[own.steps.length - 1]]) assert.ok(words.includes(name), words);
  }
  assert.ok(ownFiles.handheld.steps[0].includes("3ds/home-hub-drive folder"), "the folder's named, not left for him to look up");
  assert.match(ownFiles.camera.holds, /Wi-Fi's password/);
  assert.match(api("camera-file.ts"), /WIFI_PASSWORD/);
  assert.doesNotMatch(ownFiles.handheld.holds, /Wi-Fi/);
  assert.doesNotMatch(api("handheld-file.ts"), /wifi/i);
});
