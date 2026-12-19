// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { firstPaths } from "./first-reads.js";
import { pageReplies } from "./page-replies.js";
import { openPage, replied } from "./page-rig.js";

test("the login check and the switches are asked for together as the page opens, and the switches' answer is used once", async () => {
  /** @type {(reply: unknown) => void} */
  let answer = () => {};
  const page = await openPage({ features: { bins: true }, replies: { ...pageReplies(), "/api/health": () => new Promise((done) => void (answer = done)) } });
  assert.deepEqual(page.asks.slice(0, 2).map((one) => one.path), firstPaths, "both are on their way before the login check has answered");
  assert.equal(page.shown("dashboard"), false);
  answer({ ok: true });
  await page.settle();
  await page.pass(100);
  assert.equal(page.shown("dashboard"), true);
  assert.notEqual(page.page.querySelector('[data-page="bins"]'), null);
  assert.equal(page.asked("/api/system/features"), 1, "the answer that came early is the one the page used");
});

test("an early answer from before he logged in is thrown away, so the switches come from the login he's just made", async () => {
  const page = await openPage({ features: { bins: false }, replies: { ...pageReplies(), "/api/health": () => replied(401, { error: "Unauthorized" }), "/api/auth/login": { ok: true } } });
  assert.equal(page.shown("login-form"), true);
  page.replies["/api/system/features"] = { bins: true };
  page.replies["/api/health"] = { ok: true };
  page.byId("token").value = "made-up";
  page.byId("login-form").requestSubmit();
  await page.settle();
  await page.pass(100);
  assert.equal(page.shown("dashboard"), true);
  assert.notEqual(page.page.querySelector('[data-page="bins"]'), null, "the bins tile is drawn from the switches read after the login");
  assert.equal(page.asked("/api/system/features"), 2);
});

test("the phone page starts its first reads before the rest of its code arrives", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const scripts = [...html.matchAll(/<script type="module" src="([^"]+)"><\/script>/g)].map((one) => one[1]);
  assert.deepEqual(scripts, ["first-reads.js", "app.js"]);
  const early = readFileSync(new URL("./first-reads.js", import.meta.url), "utf8");
  assert.doesNotMatch(early, /^import /m, "nothing for it to wait for");
});
