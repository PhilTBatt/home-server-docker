import assert from "node:assert/strict";
import test from "node:test";
import { pageMap } from "./page-map.js";
import { isPrivate, wallPages } from "./pages.js";

test("the map has every page on the wall, in the list's order, with its title, the first words that open it, and whether it's a full page or private", () => {
  const map = pageMap(wallPages, ["train", "server", "pages"], ["dealwatch"], false);
  assert.equal(map.kind, "pages");
  assert.deepEqual(map.pages.map((page) => page.id), wallPages.map((page) => page.id));
  assert.deepEqual(map.pages.find((page) => page.id === "train"), { id: "train", title: "Your trains", say: "show me my trains", full: true, private: false });
  assert.deepEqual(map.pages.find((page) => page.id === "dealwatch"), { id: "dealwatch", title: "Deals", say: "show me the deals", full: false, private: true });
  assert.deepEqual([map.guest, map.hidden], [false, 0]);
});

test("in guest mode a private page isn't on the map at all, only counted", () => {
  const map = pageMap(wallPages, [], ["deals", "how"], true);
  const shut = wallPages.filter((page) => isPrivate(["deals", "how"], page.id)).map((page) => page.id);
  assert.ok(shut.includes("dealwatch") && shut.includes("how") && !shut.includes("server"));
  assert.ok(!map.pages.some((page) => shut.includes(page.id)));
  assert.deepEqual([map.guest, map.hidden, map.pages.length], [true, shut.length, wallPages.length - shut.length]);
  assert.equal(pageMap([{ id: "x", title: "X", say: [] }], [], [], false).pages[0].say, null);
});
