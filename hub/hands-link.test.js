// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { openPage } from "./page-rig.js";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
const row = '                <p id="hands-link" hidden><a class="row door" href="hands.html"><span class="row-words"><span class="door-name">Use your hands</span><span class="row-sub">Point, pinch and grab in front of a camera, and the wall follows your hand</span></span></a></p>\n';

test("the phone's Wall tab has a Use your hands row, hidden until the hub says so, as a plain link to the hub's own camera page", () => {
  assert.equal(html.split(row).length, 2, "the row is there once, exactly as written");
  assert.equal(html.split('id="hands-link"').length, 2);
  assert.equal(html.split('href="hands.html"').length, 2);
  assert.ok(readFileSync(new URL("./hands.html", import.meta.url), "utf8").includes("<h1>Hand control</h1>"), "the page it opens is in the hub's folder");
});

test("the row sits straight after Touch the wall, inside the wand's part, so it's only there with WAND on too", () => {
  const touch = html.indexOf('                <p id="touch-wall" hidden>');
  assert.ok(touch > html.indexOf('id="wand-on"'));
  assert.equal(html.indexOf(row), html.indexOf("\n", touch) + 1);
  const rows = html.lastIndexOf('<div class="rows">', touch);
  assert.ok(html.indexOf("</div>", rows) > html.indexOf(row), "in the same list of rows as Touch the wall");
});

test("the app shows the row only when the hub's features say hands is exactly true", () => {
  assert.equal(app.split('  byId("hands-link").hidden = features.hands !== true;\n').length, 2);
  assert.ok(app.includes('  byId("touch-wall").hidden = features.touch !== true;\n  byId("hands-link").hidden = features.hands !== true;\n'), "beside the line for Touch the wall");
  assert.ok(app.includes(" * @property {boolean} [touch]\n * @property {boolean} [hands]\n"), "and the features type knows it");
  assert.equal(app.split("hands-link").length, 2, "nothing else in the app touches the row");
});

test("with hands on the row shows on the Wall tab, and with only the wall and the wand it stays hidden", async () => {
  const page = await openPage({ features: { wand: true, wall: true, hands: true }, replies: pageReplies() });
  await page.click("tab-button-wall");
  assert.deepEqual([page.shown("hands-link"), page.shown("touch-wall")], [true, false]);
  const off = await openPage({ features: { wand: true, wall: true, touch: true }, replies: pageReplies() });
  await off.click("tab-button-wall");
  assert.deepEqual([off.shown("hands-link"), off.shown("touch-wall")], [false, true]);
});

test("the test rig's every-feature list has hands, so the whole app is tried with the row showing", async () => {
  assert.equal(featuresOf("all").hands, true);
  assert.equal(featuresOf("most").hands, true);
  assert.equal("hands" in featuresOf("few"), false);
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.click("tab-button-wall");
  assert.equal(page.shown("hands-link"), true);
});
