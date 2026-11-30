// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { forgetsCode, isWifiPage, pageKeys, qrPath, quietZone, sizes, wifiView } from "./wall-wifi.js";
import { pageGroups } from "./wall-pages.js";
import { detailPages } from "./wall-cards.js";

/** @type {import("./wall-wifi.js").WifiPage} */
const fromTheApi = {
  kind: "wifi",
  state: "showing",
  network: "Hub",
  size: 29,
  rows: ["11111110011010011001101111111", "10000010000000000110101000001", "10111010110100101000101011101", "10111010101000001100001011101", "10111010101011110001101011101", "10000010111111111000101000001", "11111110101010101010101111111", "00000000101001010010100000000", "10111110000000110110101111100", "01011000100110011011101010110", "00010110101010000010111101000", "11000101110000101011111010011", "01100010000010001100000111100", "11001000011111110001110110110", "00100011000111111010011100100", "10100101000101010011010001000", "00100011111010110101100101011", "10011101101110011011001011010", "10100111011110000010000110000", "10110100001000101000000010001", "10111011010110000100111111100", "00000000110001110001100010100", "11111110001011111110101010100", "10000010100011000001100011001", "10111010110100101100111111001", "10111010111100000001100011000", "10111010100111011110111111110", "10000010011000100001110011010", "11111110110001001110011011000"],
};

test("the API's real output for the Wi-Fi page is accepted, and its keys are the ones pinned", () => {
  assert.ok(isWifiPage(fromTheApi));
  assert.deepEqual(Object.keys(fromTheApi), pageKeys);
  assert.ok(isWifiPage({ kind: "wifi", state: "guest-only", network: null, size: 0, rows: [] }));
  assert.ok(isWifiPage({ kind: "wifi", state: "failed", network: null, size: 0, rows: [] }));
  assert.deepEqual(sizes, [21, 25, 29, 33, 37, 41, 45, 49, 53, 57]);
});

test("a page that's wrong anywhere is refused", () => {
  const bad = [
    null,
    [],
    { ...fromTheApi, kind: "weather" },
    { ...fromTheApi, state: "shown" },
    { ...fromTheApi, extra: 1 },
    { ...fromTheApi, password: "x" },
    { ...fromTheApi, network: "" },
    { ...fromTheApi, network: "x".repeat(33) },
    { ...fromTheApi, network: "a\u202eb" },
    { ...fromTheApi, network: 3 },
    { ...fromTheApi, size: 30 },
    { ...fromTheApi, size: 61, rows: Array.from({ length: 61 }, () => "0".repeat(61)) },
    { ...fromTheApi, rows: fromTheApi.rows.slice(1) },
    { ...fromTheApi, rows: [...fromTheApi.rows.slice(1), "2".repeat(29)] },
    { ...fromTheApi, rows: [...fromTheApi.rows.slice(1), "1".repeat(28)] },
    { kind: "wifi", state: "guest-only", network: "Hub", size: 0, rows: [] },
    { kind: "wifi", state: "guest-only", network: null, size: 0, rows: ["1"] },
  ];
  for (const value of bad) assert.equal(isWifiPage(value), false, JSON.stringify(value)?.slice(0, 80));
});

test("the code is drawn as one path of dark runs, inside a quiet zone of 4", () => {
  assert.equal(quietZone, 4);
  assert.equal(qrPath(["0110", "1001"]), "M5 4h2v1h-2zM4 5h1v1h-1zM7 5h1v1h-1z");
  assert.equal(qrPath(["000"]), "");
  const view = wifiView(fromTheApi, "guest");
  assert.equal(view.showing, true);
  assert.equal(view.box, 37);
  assert.equal(view.network, "Hub");
  assert.ok(view.path.startsWith("M4 4h7v1h-7z"));
});

test("the code shows only while the wall's own picture says guest mode too, and says why when it doesn't", () => {
  for (const mode of ["normal", "bedtime", null]) assert.deepEqual(wifiView(fromTheApi, mode), { showing: false, network: "", note: "The Wi-Fi code only shows in guest mode", box: 0, path: "" });
  assert.equal(wifiView({ kind: "wifi", state: "guest-only", network: null, size: 0, rows: [] }, "guest").note, "The Wi-Fi code only shows in guest mode");
  assert.equal(wifiView({ kind: "wifi", state: "failed", network: null, size: 0, rows: [] }, "guest").note, "The hub couldn't make the code just now");
});

test("the wall forgets the code it holds as soon as the page isn't open", () => {
  assert.equal(forgetsCode({ id: "wifi" }, null), true);
  assert.equal(forgetsCode({ id: "wifi" }, "weather"), true);
  assert.equal(forgetsCode({ id: "wifi" }, "wifi"), false);
  assert.equal(forgetsCode({ id: "weather" }, null), false);
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(wall, /if \(forgetsCode\(detail, open\?\.page\.id \?\? null\)\) Object\.assign\(detail, \{ id: null, details: null/);
});

test("the page is read while open, sits in a group on the map of maps, and its classes are its own", () => {
  assert.ok(detailPages.includes("wifi"));
  assert.ok(pageGroups.some((group) => group.ids.includes("wifi")));
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  for (const id of ["wifi", "wf-by", "wf-code", "wf-path", "wf-network", "wf-note", "wf-left"]) assert.ok(html.includes(`id="${id}"`), id);
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const start = css.indexOf("\n.wf-page {");
  assert.ok(start > 0);
  assert.equal(css.slice(0, start).match(/\.wf-[a-z]/g), null, "no wf- class is used before the page's own block");
  assert.ok(!/animation|box-shadow|backdrop|filter/.test(css.slice(start, css.indexOf("}", css.lastIndexOf(".wf-")) + 1)), "nothing costly on the projector's chip");
});
