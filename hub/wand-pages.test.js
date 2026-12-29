// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { featuresOf, pageReplies } from "./page-replies.js";
import { openPage, replied } from "./page-rig.js";
import { pagesFrom, toSend } from "./wand.js";

test("the wand's page buttons are at least 44px tall, so a thumb hits them", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const rule = css.match(/\n\.wand-page \{([^}]*)\}/);
  assert.ok(rule);
  const height = rule[1].match(/min-height: (\d+)px;/);
  assert.ok(height);
  assert.ok(Number(height[1]) >= 44, height[1]);
});

test("Back, Take it and Centre keep their words inside the button at 150% text on a small phone", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  const rule = /\n\.wand-outline \{([^}]*)\}/.exec(css)?.[1] ?? "";
  assert.match(rule, /padding: 0 6px;/);
  assert.match(rule, /min-height: 48px;/);
});

/** @param {string} id @param {object} [more] */
const wallPage = (id, more = {}) => ({ id, title: `The ${id}`, private: false, ...more });

test("a page the hub says can't go up just now is never one to send", () => {
  const read = pagesFrom({ pages: [wallPage("server"), wallPage("phone", { send: false }), wallPage("sky", { send: true }), wallPage("mail", { private: true })] });
  assert.deepEqual(toSend(read?.pages ?? []).map((page) => page.id), ["server", "sky", "mail"]);
});

test("the list to send from has only what the hub will put up, is read again when one's refused and when he comes back to it, and says so with nothing in it", async () => {
  const hub = { pages: [wallPage("server"), wallPage("security"), wallPage("phone", { send: false })], refuses: false };
  const page = await openPage({ features: featuresOf({ wand: true, wall: true }), replies: { ...pageReplies(), "/api/wall/pages": () => ({ pages: hub.pages }), "POST /api/wand/gesture": () => (hub.refuses ? replied(403, { error: "That page is private, so it isn't shown while the hub is in guest mode" }) : { seq: 1, kept: true }) } });
  await page.open("wall/wand");
  await page.settle();
  const rows = () => page.page.querySelectorAll("#wand-pages .wand-page").map((/** @type {any} */ row) => row.dataset.page);
  const send = async (/** @type {string} */ id) => {
    await page.click(page.page.querySelector(`#wand-pages [data-page="${id}"]`));
    await page.click(page.page.querySelector("#wand-send"));
    await page.settle();
  };
  assert.deepEqual(rows(), ["server", "security"]);
  await send("server");
  assert.equal(page.text("wand-send-status"), "Sent The server to the wall.");
  assert.deepEqual(rows(), ["server", "security"]);
  hub.refuses = true;
  hub.pages = [wallPage("server"), wallPage("security", { send: false })];
  await send("security");
  assert.match(page.text("wand-send-status"), /^That page is private/);
  assert.deepEqual(rows(), ["server"], "what it can't have any more is off the list");
  assert.equal(page.page.querySelector("#wand-send").disabled, true, "and it isn't still picked");
  hub.pages = [wallPage("server", { send: false })];
  await page.open("home");
  await page.open("wall/wand");
  await page.settle();
  assert.deepEqual(rows(), []);
  assert.equal(page.text("wand-pages"), "Nothing can go on the wall just now.");
});

test("a list of pages that couldn't be got, or couldn't be read, is asked for again by itself", async () => {
  for (const wrong of [() => replied(500, { error: "starting" }), () => ({ pages: "none" })]) {
    let well = false;
    const page = await openPage({ features: featuresOf({ wand: true, wall: true }), replies: { ...pageReplies(), "/api/wall/pages": () => (well ? { pages: [wallPage("server")] } : wrong()) } });
    await page.open("wall/wand");
    await page.settle();
    assert.match(page.text("wand-pages"), /^Couldn't/);
    well = true;
    await page.pass(15_000, 1_000);
    assert.equal(page.page.querySelectorAll("#wand-pages .wand-page").length, 1);
  }
});
