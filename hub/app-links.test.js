// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { featuresOf, pageReplies } from "./page-replies.js";
import { openPage } from "./page-rig.js";
import { isTab, pageOf, routeFrom } from "./sections.js";
import { settingsLinks } from "./settings-view.js";

const read = (/** @type {string} */ path) => readFileSync(new URL(`../api/src/modules/${path}`, import.meta.url), "utf8");
const links = [...read("notify/app-links.ts").matchAll(/^ {2}(\w+): (?:app|`\$\{app\}([^`]*)`),$/gm)].map(([, name, hash]) => ({ name, hash: hash ?? "" }));

test("every page a phone notification or the Settings page opens is one the router knows, at a view that page has", () => {
  assert.match(read("notify/app-links.ts"), /^const app = "https:\/\/hub\.home\/";$/m);
  assert.equal(links.length, [...read("notify/app-links.ts").matchAll(/^ {2}\w+: /gm)].length);
  assert.ok(links.length >= 13);
  const privacy = /privacy: "\/(#[a-z]+)"/.exec(read("settings/general.ts"))?.[1] ?? "";
  assert.ok(settingsLinks.includes(`/${privacy}`));
  for (const { name, hash } of [...links, { name: "the Settings page's privacy link", hash: privacy }]) {
    const [page, view] = hash.replace("#", "").split("/");
    const route = routeFrom(hash);
    assert.equal(route.page, hash === "" ? "home" : page, name);
    assert.ok(pageOf(route.page) !== null, name);
    assert.equal(route.view, view ?? null, name);
  }
});

test("a tap on a notification lands on its page with the app open or shut, and back goes up from it, or to where he was", async () => {
  for (const { name, hash } of links) {
    const [id, view] = hash === "" ? ["home", undefined] : hash.replace("#", "").split("/");
    for (const how of ["shut", "open"]) {
      const page = await openPage({ features: featuresOf("all"), replies: pageReplies(), ...(how === "shut" ? { hash } : {}) });
      if (how === "open" && hash !== "") page.view.location.hash = hash;
      await page.pass(5);
      assert.equal(page.shown(`page-${id}`), true, name);
      if (view !== undefined) assert.equal(page.byId(`view-${id}-${view}`).hidden, false, name);
      if (hash === "" || isTab(id)) continue;
      await page.click(page.page.querySelector(`#page-${id} .page-back`));
      await page.pass(5);
      assert.equal(page.shown(how === "shut" ? `page-${pageOf(id)?.tab}` : "page-home"), true, `${name}, ${how}`);
    }
  }
});

test("a note already on the phone from before still opens More, and On my way still says so", async () => {
  const before = await openPage({ features: featuresOf("all"), replies: pageReplies(), hash: "#server" });
  assert.equal(before.shown("page-more"), true);
  const going = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/trains/on-board": { ok: true } }, hash: "#on-my-way" });
  await going.settle();
  assert.equal(going.asked("/api/trains/on-board", "POST"), 1);
});
