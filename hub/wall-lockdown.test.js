import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { lockdownHint, lockdownTitle, lockedDown, lockedTargets, restsLocked } from "./wall-lockdown.js";

test("only a picture or a Jarvis view that says lockdown true is locked down", () => {
  assert.equal(lockedDown({ lockdown: true }), true);
  for (const picture of [null, undefined, {}, { lockdown: false }, { lockdown: "true" }]) assert.equal(lockedDown(picture), false, JSON.stringify(picture));
  for (const jarvis of [null, undefined, {}, { lockdown: false }, { lockdown: "true" }]) assert.equal(lockedDown({}, jarvis), false, JSON.stringify(jarvis));
  assert.equal(lockedDown({}, { lockdown: true }), true, "the view Jarvis waits on says it first");
  assert.equal(lockedDown(null, { lockdown: true }), true);
});

test("locked, the wall rests whatever else is going on, and the remote's pointer reaches nothing", () => {
  assert.equal(restsLocked(false, { lockdown: true }), true);
  assert.equal(restsLocked(false, {}), false);
  assert.equal(restsLocked(true, {}), true);
  assert.deepEqual(lockedTargets([1, 2], { lockdown: true }), []);
  assert.deepEqual(lockedTargets([1, 2], {}), [1, 2]);
  assert.equal(restsLocked(false, {}, { lockdown: true }), true);
  assert.deepEqual(lockedTargets([1, 2], {}, { lockdown: true }), []);
});

test("the words are plain, at least 14px on the wall, and their classes don't clash with the wall's others", async () => {
  assert.equal(lockdownTitle, "Locked down");
  assert.match(lockdownHint, /phone/);
  const css = await readFile(new URL("./wall.css", import.meta.url), "utf8");
  const html = await readFile(new URL("./wall.html", import.meta.url), "utf8");
  for (const name of ["ld-title", "ld-hint"]) {
    assert.equal((html.match(new RegExp(`class="${name}"`, "g")) ?? []).length, 1, name);
    assert.equal((html.match(new RegExp(`id="${name}"`, "g")) ?? []).length, 1, name);
  }
  assert.equal((css.match(/\.ld-[a-z]+/g) ?? []).filter((name) => ![".ld-title", ".ld-hint", ".ld-on"].includes(name)).length, 0);
  const sizes = [...css.slice(css.indexOf(".ld-title,")).matchAll(/font-size: (\d+)px/g)].map((match) => Number(match[1]));
  assert.ok(sizes.length === 2 && sizes.every((size) => size >= 14), String(sizes));
});
